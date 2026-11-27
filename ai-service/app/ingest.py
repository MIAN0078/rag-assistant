import logging

from .chunker import chunk_pages
from .config import settings
from .db import pool
from .embeddings import embed_documents
from .extract import extract_pages

log = logging.getLogger("ingest")


def _set_status(doc_id: str, status: str, error: str | None = None,
                page_count: int | None = None, chunk_count: int | None = None) -> None:
    with pool.connection() as conn:
        conn.execute(
            """UPDATE documents
               SET status = %s::document_status, error_message = %s,
                   page_count = COALESCE(%s, page_count),
                   chunk_count = COALESCE(%s, chunk_count),
                   updated_at = now()
               WHERE id = %s""",
            (status, error, page_count, chunk_count, doc_id),
        )


def ingest_document(doc_id: str) -> None:
    log.info("ingest.start document_id=%s", doc_id)
    try:
        with pool.connection() as conn:
            row = conn.execute(
                "SELECT storage_path, mime_type FROM documents WHERE id = %s", (doc_id,)
            ).fetchone()
        if row is None:
            log.warning("ingest.missing document_id=%s", doc_id)
            return
        path, mime = row

        _set_status(doc_id, "processing")
        pages = extract_pages(path, mime)
        chunks = chunk_pages(pages, settings.chunk_size, settings.chunk_overlap)
        if not chunks:
            raise ValueError("Document produced no chunks")

        vectors: list = []
        texts = [c[1] for c in chunks]
        for i in range(0, len(texts), 32):  # batches
            vectors.extend(embed_documents(texts[i:i + 32]))

        rows = [
            (doc_id, idx, page, text, vec)
            for idx, ((page, text), vec) in enumerate(zip(chunks, vectors))
        ]
        with pool.connection() as conn:
            conn.execute("DELETE FROM document_chunks WHERE document_id = %s", (doc_id,))
            with conn.cursor() as cur:
                cur.executemany(
                    """INSERT INTO document_chunks
                       (document_id, chunk_index, page_number, content, embedding)
                       VALUES (%s, %s, %s, %s, %s)""",
                    rows,
                )
        _set_status(doc_id, "completed", page_count=len(pages), chunk_count=len(rows))
        log.info("ingest.done document_id=%s chunks=%d", doc_id, len(rows))
    except Exception as exc:  # noqa: BLE001
        log.exception("ingest.failed document_id=%s", doc_id)
        _set_status(doc_id, "failed", error=str(exc)[:500])