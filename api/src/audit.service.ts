import { Inject, Injectable, Logger } from '@nestjs/common';
import { Pool } from 'pg';
import { DB } from './database';

@Injectable()
export class AuditService {
  private readonly logger = new Logger('audit');

  constructor(@Inject(DB) private db: Pool) {}

  async record(
    userId: string | null,
    action: string,
    resourceType?: string,
    resourceId?: string,
    ip?: string,
    metadata: Record<string, unknown> = {},
  ) {
    this.logger.log(JSON.stringify({ userId, action, resourceType, resourceId, ip }));
    try {
      await this.db.query(
        `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, ip, metadata)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, action, resourceType ?? null, resourceId ?? null, ip ?? null, JSON.stringify(metadata)],
      );
    } catch (e) {
      this.logger.error(`audit write failed: ${(e as Error).message}`);
    }
  }
}