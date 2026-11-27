import re


def chunk_text(text: str, size: int = 900, overlap: int = 150) -> list[str]:
    """Sliding window chunking jo sentence/word boundary par todta hai."""
    if overlap >= size // 2:
        raise ValueError("overlap must be smaller than half of chunk size")

    text = re.sub(r"\s+", " ", text).strip()
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            cut = max(text.rfind(". ", start, end), text.rfind(" ", start, end))
            if cut > start + size // 2:
                end = cut + 1
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    return chunks


def chunk_pages(pages: list[tuple[int, str]], size: int, overlap: int) -> list[tuple[int, str]]:
    """[(page, text)] -> [(page, chunk)] taake citation mein page number rahe."""
    result: list[tuple[int, str]] = []
    for page_number, text in pages:
        for piece in chunk_text(text, size, overlap):
            result.append((page_number, piece))
    return result