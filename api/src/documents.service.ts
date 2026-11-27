import { ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { Pool } from 'pg';
import { AuditService } from './audit.service';
import { DB } from './database';
import { StorageAdapter } from './storage';
import { MAX_DOCS_PER_USER, UploadedFileLike, validateUpload } from './upload-validation';

const COLUMNS =
  'id, original_name, mime_type, size_bytes, status, error_message, page_count, chunk_count, created_at';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger('documents');

  constructor(
    @Inject(DB) private db: Pool,
    private storage: StorageAdapter,
    private audit: AuditService,
  ) {}

  async list(userId: string) {
    const { rows } = await this.db.query(
      `SELECT ${COLUMNS} FROM documents WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return rows;
  }

  /** Ownership check: doosre user ka document "not found" aata hai. */
  async getOwned(userId: string, id: string) {
    const { rows } = await this.db.query(
      'SELECT id, storage_path FROM documents WHERE id = $1 AND user_id = $2',
      [id, userId],
    );
    if (!rows[0]) throw new NotFoundException('Document not found');
    return rows[0] as { id: string; storage_path: string };
  }

  async create(userId: string, file: UploadedFileLike, ip?: string) {
    const mime = validateUpload(file);

    const { rows: count } = await this.db.query(
      'SELECT count(*)::int AS n FROM documents WHERE user_id = $1',
      [userId],
    );
    if (count[0].n >= MAX_DOCS_PER_USER) {
      throw new ForbiddenException(`Document limit reached (${MAX_DOCS_PER_USER})`);
    }

    const id = randomUUID();
    const ext = mime === 'application/pdf' ? '.pdf' : '.txt';
    const storagePath = await this.storage.save(userId, id, ext, file.buffer);
    const originalName = path.basename(file.originalname).slice(0, 255);

    const { rows } = await this.db.query(
      `INSERT INTO documents (id, user_id, original_name, mime_type, size_bytes, storage_path)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
      [id, userId, originalName, mime, file.size, storagePath],
    );
    await this.audit.record(userId, 'document.upload', 'document', id, ip, {
      name: originalName,
      size: file.size,
    });

    void this.triggerIngest(id);
    return rows[0];
  }

  async remove(userId: string, id: string, ip?: string) {
    const doc = await this.getOwned(userId, id);
    await this.db.query('DELETE FROM documents WHERE id = $1 AND user_id = $2', [id, userId]);
    await this.storage.remove(doc.storage_path);
    await this.audit.record(userId, 'document.delete', 'document', id, ip);
  }

  private async triggerIngest(documentId: string) {
    try {
      const res = await fetch(`${process.env.AI_SERVICE_URL}/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': process.env.INTERNAL_API_KEY ?? '',
        },
        body: JSON.stringify({ document_id: documentId }),
      });
      if (!res.ok) throw new Error(`AI service responded ${res.status}`);
    } catch (e) {
      this.logger.error(`ingest trigger failed for ${documentId}: ${(e as Error).message}`);
      await this.db.query(
        `UPDATE documents SET status = 'failed', error_message = $2, updated_at = now() WHERE id = $1`,
        [documentId, 'Could not start processing. Please re-upload.'],
      );
    }
  }
}