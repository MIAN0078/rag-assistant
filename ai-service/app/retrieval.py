from .config import settings
from .db import pool
from .embeddings import embed_query

SQL = """
SELECT c.id::text, c.document_id::text, d.original_name, c.page_number, c.chunk_index,
       c.content, 1 - (c.embedding <=> %(q)s) AS score
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
WHERE d.user_id = %(user_id)s
  AND d.status = 'completed'
  {doc_filter}
ORDER BY c.embedding <=> %(q)s
LIMIT %(k)s
"""


def retrieve(user_id: str, question: str, document_ids: list[str] | None = None) -> list[dict]:
    """Sirf is user ke documents mein search hota hai (ownership isolation)."""
    params = {"q": embed_query(question), "user_id": user_id, "k": settings.top_k}
    doc_filter = ""
    if document_ids:
        doc_filter = "AND d.id = ANY(%(doc_ids)s::uuid[])"
        params["doc_ids"] = document_ids

    with pool.connection() as conn:
        rows = conn.execute(SQL.format(doc_filter=doc_filter), params).fetchall()

    keys = ["chunk_id", "document_id", "document_name", "page_number",
            "chunk_index", "content", "score"]
    return [dict(zip(keys, r)) for r in rows]


def filter_relevant(chunks: list[dict], min_score: float | None = None) -> list[dict]:
    threshold = settings.min_score if min_score is None else min_score
    return [c for c in chunks if c["score"] >= threshold]