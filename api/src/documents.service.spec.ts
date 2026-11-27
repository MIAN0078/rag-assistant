import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { DocumentsService } from './documents.service';

function setup(rows: any[]) {
  const db = { query: jest.fn().mockResolvedValue({ rows }) };
  const storage = { save: jest.fn(), remove: jest.fn() };
  const audit = { record: jest.fn() };
  const svc = new DocumentsService(db as any, storage as any, audit as any);
  return { svc, db, storage, audit };
}

describe('DocumentsService ownership', () => {
  it('getOwned filters by user_id and throws NotFound for foreign documents', async () => {
    const { svc, db } = setup([]); // DB koi row nahi deta = document is user ka nahi
    await expect(svc.getOwned('user-2', 'doc-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('user_id = $2'), ['doc-1', 'user-2']);
  });

  it('remove never touches storage when the document is not owned', async () => {
    const { svc, storage, audit } = setup([]);
    await expect(svc.remove('user-2', 'doc-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.remove).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('remove deletes row, file and writes an audit log for the owner', async () => {
    const { svc, storage, audit } = setup([{ id: 'doc-1', storage_path: '/data/uploads/u/doc-1.pdf' }]);
    await svc.remove('user-1', 'doc-1', '127.0.0.1');
    expect(storage.remove).toHaveBeenCalledWith('/data/uploads/u/doc-1.pdf');
    expect(audit.record).toHaveBeenCalledWith('user-1', 'document.delete', 'document', 'doc-1', '127.0.0.1');
  });

  it('create blocks uploads beyond the per-user limit', async () => {
    const { svc, storage } = setup([{ n: 20 }]);
    const file = {
      originalname: 'a.pdf', mimetype: 'application/pdf', size: 50, buffer: Buffer.from('%PDF-1.4'),
    };
    await expect(svc.create('user-1', file)).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.save).not.toHaveBeenCalled();
  });
});