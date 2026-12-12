from __future__ import annotations

import io

from docx import Document

from extractor.models import ExtractedResult, ExtractionError
from generated.extraction_complete import Hint, Kind
from generated.extraction_fail import ReasonCode


def extract_docx(data: bytes) -> ExtractedResult:
    try:
        doc = Document(io.BytesIO(data))
    except Exception as exc:
        raise ExtractionError(ReasonCode.UNSUPPORTED_FILE, f"Invalid DOCX: {exc}") from exc

    blocks: list[str] = []
    hints: list[Hint] = []
    cursor = 0

    for para in doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        if blocks:
            cursor += 1  # "\n" separator
        start = cursor
        end = start + len(text)
        blocks.append(text)
        hints.append(Hint(kind=Kind.paragraph, start=start, end=end))
        cursor = end

    plain = "\n".join(blocks)
    if not plain.strip():
        raise ExtractionError(ReasonCode.EMPTY_TEXT, "DOCX contains no readable paragraphs.")

    return ExtractedResult(
        plain_text=plain,
        hints=hints,
        page_count=1,
        meta={"extractor": "python-docx", "paragraphs": len(blocks)},
    )
