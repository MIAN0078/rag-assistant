# AI Knowledge Assistant (RAG)

Upload PDF/TXT documents and ask questions. Answers stream in real time and cite the exact source chunks.

## Architecture

```
Next.js ──REST/SSE──► NestJS API ──HTTP (X-Internal-Key)──► FastAPI AI service
                         │                                        │
                         └────────► PostgreSQL + pgvector ◄───────┘
                         └──► shared volume /data/uploads (storage adapter)
```

| Layer | Tech | Responsibility |
|---|---|---|
| web | Next.js 14, React | Auth, document library, streaming chat, citations |
| api | NestJS, pg | JWT auth, uploads, ownership, rate limits, audit logs, SSE proxy |
| ai-service | FastAPI, fastembed, pgvector, OpenAI-compatible LLM | Extraction, chunking, embeddings, retrieval, RAG |
| db | PostgreSQL 16 + pgvector | Users, documents, chunks, conversations, messages, audit logs |

## Run

```bash
cp .env.example .env     # set LLM_API_KEY, LLM_BASE_URL, LLM_MODEL
docker compose up --build
```

Open http://localhost:3000. Health: http://localhost:8000/health

## RAG pipeline

1. **Upload**: validated (extension, MIME, PDF magic bytes, size <= 10 MB, max 20 docs/user), status `queued`.
2. **Ingestion** (background): extract text per page, chunk (900 chars, 150 overlap), embed (BAAI/bge-small-en-v1.5, 384-d), store in pgvector. Status `processing`, then `completed` or `failed`.
3. **Chat**: question embedded, top-5 cosine search restricted to the user's own completed documents, chunks below `min_score` (0.5) discarded.
4. **No evidence**: the LLM is not called; the assistant replies "I cannot answer this from the uploaded sources."
5. **Evidence**: prompt with numbered sources, streamed answer with inline `[n]` citations; sources (document, page, snippet, score) are saved with the message.

## Security

- bcrypt password hashing, JWT (1 day), DTO validation
- Every document/conversation query filters by `user_id`; foreign resources return 404
- Vector search is scoped by `user_id` in SQL, so cross-user retrieval is impossible
- AI service protected by an internal API key (constant-time compare)
- Rate limits: 60 req/min global; auth 5-10/min, upload 10/min, chat 15/min
- Stored files are named by UUID (no path traversal)
- Prompt treats sources as untrusted data (prompt-injection mitigation)
- Audit log table and structured logs for signup, login, failed login, upload, delete, chat

## Tests

```bash
cd api && npm install && npm test        # upload validation, ownership, chat API
cd ai-service && pytest -q               # chunking, filtering, prompt building
```

## Configuration

| Variable | Purpose |
|---|---|
| LLM_API_KEY / LLM_BASE_URL / LLM_MODEL | Any OpenAI-compatible provider (e.g. Groq) |
| JWT_SECRET, INTERNAL_API_KEY | Change for production |
| `min_score`, `top_k`, `chunk_size` (ai-service/app/config.py) | Retrieval tuning |

## Limitations and future work

- Scanned PDFs need OCR (not included)
- English-focused embedding model; use a multilingual model for other languages
- Ingestion uses FastAPI background tasks; a queue (Celery/RQ) would add retries
- Replace `LocalStorage` with an S3/MinIO adapter for production