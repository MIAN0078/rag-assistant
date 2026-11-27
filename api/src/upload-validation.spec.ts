import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { MAX_BYTES, validateUpload } from './upload-validation';

const file = (over: Partial<any> = {}) => ({
  originalname: 'doc.pdf',
  mimetype: 'application/pdf',
  size: 100,
  buffer: Buffer.from('%PDF-1.7 content'),
  ...over,
});

describe('validateUpload', () => {
  it('accepts a valid PDF', () => {
    expect(validateUpload(file())).toBe('application/pdf');
  });

  it('accepts a valid TXT', () => {
    const f = file({ originalname: 'a.txt', mimetype: 'text/plain', buffer: Buffer.from('hello') });
    expect(validateUpload(f)).toBe('text/plain');
  });

  it('rejects missing file', () => {
    expect(() => validateUpload(undefined)).toThrow(BadRequestException);
  });

  it('rejects empty file', () => {
    expect(() => validateUpload(file({ size: 0 }))).toThrow(BadRequestException);
  });

  it('rejects files over 10 MB', () => {
    expect(() => validateUpload(file({ size: MAX_BYTES + 1 }))).toThrow(PayloadTooLargeException);
  });

  it('rejects disallowed extensions', () => {
    expect(() => validateUpload(file({ originalname: 'virus.exe' }))).toThrow(BadRequestException);
  });

  it('rejects fake PDF (wrong magic bytes)', () => {
    expect(() => validateUpload(file({ buffer: Buffer.from('not a pdf') }))).toThrow(BadRequestException);
  });

  it('rejects wrong mime type', () => {
    expect(() => validateUpload(file({ mimetype: 'image/png' }))).toThrow(BadRequestException);
  });

  it('rejects binary data disguised as TXT', () => {
    const f = file({ originalname: 'a.txt', mimetype: 'text/plain', buffer: Buffer.from([65, 0, 66]) });
    expect(() => validateUpload(f)).toThrow(BadRequestException);
  });
});