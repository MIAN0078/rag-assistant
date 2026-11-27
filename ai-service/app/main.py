import json
import logging
import secrets
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .config import settings
from .db import pool
from .embeddings import get_model
from .ingest import ingest_document
from .llm import NO_ANSWER, build_messages, stream_answer
from .retrieval import filter_relevant, retrieve

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("ai")


@asynccontextmanager
async def lifespan(_: FastAPI):
    pool.open()
    get_model()  # model warm-up
    yield
    pool.close()


app = FastAPI(title="RAG AI Service", lifespan=lifespan)


def verify_key(x_internal_key: str = Header(default="")) -> None:
    if not secrets.compare_digest(x_internal_key, settings.internal_api_key):
        raise HTTPException(status_code=401, detail="Invalid internal key")


class IngestRequest(BaseModel):
    document_id: str


class HistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    user_id: str
    question: str = Field(min_length=1, max_length=2000)
    document_ids: list[str] | None = None
    history: list[HistoryItem] = []


def sse(event: str, data) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def to_source(index: int, c: dict) -> dict:
    return {
        "index": index,
        "chunk_id": c["chunk_id"],
        "document_id": c["document_id"],
        "document_name": c["document_name"],
        "page": c["page_number"],
        "snippet": c["content"][:300],
        "score": round(float(c["score"]), 4),
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/ingest", status_code=202, dependencies=[Depends(verify_key)])
def ingest(req: IngestRequest, background: BackgroundTasks):
    background.add_task(ingest_document, req.document_id)
    return {"accepted": True, "document_id": req.document_id}


@app.post("/chat/stream", dependencies=[Depends(verify_key)])
async def chat_stream(req: ChatRequest):
    async def events():
        try:
            chunks = await run_in_threadpool(retrieve, req.user_id, req.question, req.document_ids)
            relevant = filter_relevant(chunks)
            log.info("chat.retrieve user=%s found=%d relevant=%d top=%.3f",
                     req.user_id, len(chunks), len(relevant),
                     chunks[0]["score"] if chunks else 0.0)

            if not relevant:  # no useful evidence -> LLM call hi nahi hota
                yield sse("sources", [])
                yield sse("token", {"t": NO_ANSWER})
                yield sse("done", {"grounded": False})
                return

            yield sse("sources", [to_source(i, c) for i, c in enumerate(relevant, start=1)])
            messages = build_messages(
                req.question, relevant, [h.model_dump() for h in req.history]
            )
            async for token in stream_answer(messages):
                yield sse("token", {"t": token})
            yield sse("done", {"grounded": True})
        except Exception:  # noqa: BLE001
            log.exception("chat.failed user=%s", req.user_id)
            yield sse("error", {"message": "Answer generation failed. Please try again."})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )