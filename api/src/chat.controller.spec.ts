import { INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ChatController } from './chat.controller';
import { ChatService, parseSse } from './chat.service';

const CONV = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

describe('Chat API', () => {
  let app: INestApplication;
  let token: string;
  const service = {
    listConversations: jest.fn().mockResolvedValue([]),
    createConversation: jest.fn(),
    messages: jest.fn(),
    ask: jest.fn(async (_u: string, _id: string, _dto: any, res: any) => {
      res.status(200).json({ ok: true });
    }),
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'test-secret' })],
      controllers: [ChatController],
      providers: [{ provide: ChatService, useValue: service }],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();
    token = app.get(JwtService).sign({ sub: 'user-1', email: 'a@b.c' });
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('rejects requests without a token (401)', async () => {
    await request(app.getHttpServer()).get('/conversations').expect(401);
    await request(app.getHttpServer()).post(`/conversations/${CONV}/messages`).send({ question: 'hi' }).expect(401);
  });

  it('rejects an empty question (400)', async () => {
    await request(app.getHttpServer())
      .post(`/conversations/${CONV}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({ question: '' })
      .expect(400);
    expect(service.ask).not.toHaveBeenCalled();
  });

  it('rejects an invalid conversation id (400)', async () => {
    await request(app.getHttpServer())
      .post('/conversations/not-a-uuid/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'hello' })
      .expect(400);
  });

  it('passes the authenticated user id to the service', async () => {
    await request(app.getHttpServer())
      .post(`/conversations/${CONV}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'What is in my file?' })
      .expect(200);
    expect(service.ask).toHaveBeenCalledWith('user-1', CONV, expect.objectContaining({ question: 'What is in my file?' }), expect.anything(), expect.anything());
  });

  it("returns 404 for another user's conversation", async () => {
    service.messages.mockRejectedValueOnce(new NotFoundException());
    await request(app.getHttpServer())
      .get(`/conversations/${CONV}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });
});

describe('parseSse', () => {
  it('parses an event block', () => {
    expect(parseSse('event: token\ndata: {"t":"Hi"}')).toEqual({ event: 'token', data: { t: 'Hi' } });
  });
  it('returns null for invalid JSON', () => {
    expect(parseSse('event: token\ndata: {broken')).toBeNull();
  });
});