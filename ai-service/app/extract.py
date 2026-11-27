from pypdf import PdfReader


def extract_pages(path: str, mime_type: str) -> list[tuple[int, str]]:
    """Returns [(page_number, text)]. Raises ValueError agar text na mile."""
    if mime_type == "application/pdf":
        reader = PdfReader(path)
        pages = [(i + 1, page.extract_text() or "") for i, page in enumerate(reader.pages)]
    else:
        with open(path, encoding="utf-8", errors="ignore") as f:
            pages = [(1, f.read())]

    if not any(text.strip() for _, text in pages):
        raise ValueError("No extractable text found (file may be scanned or empty)")
    return pages