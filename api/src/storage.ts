import { Injectable } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';

// Adapter interface: baad mein S3/MinIO ka adapter bana kar swap kar sakte hain.
export abstract class StorageAdapter {
  abstract save(userId: string, docId: string, ext: string, data: Buffer): Promise<string>;
  abstract remove(storagePath: string): Promise<void>;
}

@Injectable()
export class LocalStorage extends StorageAdapter {
  private root = process.env.UPLOAD_DIR || '/data/uploads';

  async save(userId: string, docId: string, ext: string, data: Buffer) {
    const dir = path.join(this.root, userId);
    await fs.mkdir(dir, { recursive: true });
    // File ka naam UUID hai, user ka diya naam nahi: path traversal possible nahi.
    const file = path.join(dir, `${docId}${ext}`);
    await fs.writeFile(file, data);
    return file;
  }

  async remove(storagePath: string) {
    await fs.rm(storagePath, { force: true });
  }
}