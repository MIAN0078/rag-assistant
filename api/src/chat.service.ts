import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { Pool } from 'pg';
import { AuditService } from './audit.service';
import { AskDto } from './chat.dto';
import { DB } from './database';

/** SSE ka ek block ("event: x\ndata: {...}") parse karta hai. */
export function parseSse(block: string): { event: string; data: any } | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trim());
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) };
  } catch {
    return null;
  }
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger('chat');

  constructor(
    @Inject(DB) private db: Pool,
    private audit: AuditService,
  ) {}

  async listConversations(userId: string) {
    const { rows } = await this.db.query(
      'SELECT id, title, updated_at FROM conversations WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 50',
      [userId],
    );
    return rows;
  }

  async createConversation(userId: string, title?: string) {
    const { rows } = await this.db.query(
      `INSERT INTO conversations (user_id, title)
       VALUES ($1, COALESCE($2::text, 'New conversation')) RETURNING id, title, updated_at`,
      [userId, title ?? null],
    );
    return rows[0];
  }

  /** Ownership check: conversation kisi aur ki ho to NotFound. */
  async getOwned(userId: string, id: string) {
    const { rows } = await this.db.query(
      'SELECT id FROM conversations WHERE id = $1 AND user_id = $2',
      [id, userId],
    );
    if (!rows[0]) throw new NotFoundException('Conversation not found');
  }

  async messages(userId: string, conversationId: string) {
    await this.getOwned(userId, conversationId);
    const { rows } = await this.db.query(
      `SELECT id, role, content, citations, created_at
       FROM messages WHERE conversation_id = $1 ORDER BY created_at`,
      [conversationId],
    );
    return rows;
  }

  async ask(userId: string, conversationId: string, dto: AskDto, res: Response, ip?: string) {
    await this.getOwned(userId, conversationId);

    if (dto.documentIds?.length) {
      const { rows } = await this.db.query(
        'SELECT id FROM documents WHERE user_id = $1 AND id = ANY($2::uuid[])',
        [userId, dto.documentIds],
      );
      if (rows.length !== new Set(dto.documentIds).size) {
        throw new NotFoundException('Document not found');
      }
    }

    const { rows: history } = await this.db.query(
      `SELECT role, content FROM (
         SELECT role, content, created_at FROM messages
         WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 6
       ) t ORDER BY created_at`,
      [conversationId],
    );

    await this.db.query(
      `INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'user', $2)`,
      [conversationId, dto.question],
    );
    await this.db.query(
      `UPDATE conversations
       SET updated_at = now(),
           title = CASE WHEN title = 'New conversation' THEN left($2, 60) ELSE title END
       WHERE id = $1`,
      [conversationId, dto.question],
    );
    await this.audit.record(userId, 'chat.ask', 'conversation', conversationId, ip, {
      docFilter: dto.documentIds?.length ?? 0,
    });

    res.status(200).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();

    const controller = new AbortController();
    res.on('close', () => controller.abort());

    let answer = '';
    let sources: unknown[] = [];
    let failed = false;

    try {
      const upstream = await fetch(`${process.env.AI_SERVICE_URL}/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': process.env.INTERNAL_API_KEY ?? '',
        },
        body: JSON.stringify({
          user_id: userId,
          question: dto.question,
          document_ids: dto.documentIds?.length ? dto.documentIds : null,
          history,
        }),
        signal: controller.signal,
      });
      if (!upstream.ok || !upstream.body) throw new Error(`AI service responded ${upstream.status}`);

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        res.write(text); // browser ko wese hi forward
        buffer += text;
        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const ev = parseSse(buffer.slice(0, idx));
          buffer = buffer.slice(idx + 2);
          if (!ev) continue;
          if (ev.event === 'sources') sources = ev.data;
          else if (ev.event === 'token') answer += ev.data.t;
          else if (ev.event === 'error') failed = true;
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        failed = true;
        this.logger.error(`stream failed: ${(e as Error).message}`);
        res.write(`event: error\ndata: ${JSON.stringify({ message: 'AI service unavailable' })}\n\n`);
      }
    }

    if (answer && !failed && !controller.signal.aborted) {
      await this.db.query(
        `INSERT INTO messages (conversation_id, role, content, citations)
         VALUES ($1, 'assistant', $2, $3::jsonb)`,
        [conversationId, answer, JSON.stringify(sources)],
      );
    }
    res.end();
  }
}