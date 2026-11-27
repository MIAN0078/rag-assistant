import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import * as path from 'path';

export const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_DOCS_PER_USER = 20;

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** File check karta hai aur sahi mime type return karta hai. Galat ho to exception. */
export function validateUpload(file?: UploadedFileLike): 'application/pdf' | 'text/plain' {
  if (!file) throw new BadRequestException('File is required (field name: file)');
  if (file.size === 0) throw new BadRequestException('File is empty');
  if (file.size > MAX_BYTES) throw new PayloadTooLargeException('File exceeds the 10 MB limit');

  const ext = path.extname(file.originalname).toLowerCase();

  if (ext === '.pdf') {
    const isPdfMagic = file.buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    if (file.mimetype !== 'application/pdf' || !isPdfMagic) {
      throw new BadRequestException('File is not a valid PDF');
    }
    return 'application/pdf';
  }

  if (ext === '.txt') {
    if (file.mimetype !== 'text/plain') throw new BadRequestException('File is not a valid text file');
    if (file.buffer.includes(0)) throw new BadRequestException('Text file contains binary data');
    return 'text/plain';
  }

  throw new BadRequestException('Only PDF and TXT files are allowed');
}