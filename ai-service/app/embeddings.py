import numpy as np
from fastembed import TextEmbedding

from .config import settings

_model: TextEmbedding | None = None


def get_model() -> TextEmbedding:
    global _model
    if _model is None:
        _model = TextEmbedding(model_name=settings.embedding_model)
    return _model


def embed_documents(texts: list[str]) -> list[np.ndarray]:
    return [np.array(v) for v in get_model().embed(texts)]


def embed_query(query: str) -> np.ndarray:
    return np.array(next(iter(get_model().query_embed(query))))