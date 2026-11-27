import pytest

from app.chunker import chunk_pages, chunk_text
from app.llm import NO_ANSWER, build_messages
from app.retrieval import filter_relevant


def test_chunks_respect_size_and_overlap():
    text = "Sentence number one. " * 200
    chunks = chunk_text(text, size=300, overlap=50)
    assert len(chunks) > 1
    assert all(len(c) <= 300 for c in chunks)


def test_empty_text_gives_no_chunks():
    assert chunk_text("   \n  ") == []


def test_invalid_overlap_rejected():
    with pytest.raises(ValueError):
        chunk_text("abc", size=100, overlap=80)


def test_chunk_pages_keeps_page_numbers():
    result = chunk_pages([(1, "alpha " * 50), (2, "beta " * 50)], 100, 20)
    assert {p for p, _ in result} == {1, 2}


def test_low_scores_are_filtered_out():
    chunks = [{"score": 0.9}, {"score": 0.3}]
    assert filter_relevant(chunks, 0.5) == [{"score": 0.9}]
    assert filter_relevant([{"score": 0.1}], 0.5) == []


def test_prompt_contains_numbered_sources_and_history():
    chunks = [{"document_name": "a.pdf", "page_number": 2, "content": "Hello world"}]
    msgs = build_messages("What?", chunks, [{"role": "user", "content": "hi"}])
    assert msgs[0]["role"] == "system" and NO_ANSWER in msgs[0]["content"]
    assert msgs[1] == {"role": "user", "content": "hi"}
    assert "[1] (file: a.pdf, page 2)" in msgs[-1]["content"]