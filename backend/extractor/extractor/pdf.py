from __future__ import annotations

import io

from pypdf import PdfReader

from extractor.models import ExtractedResult, ExtractionError
from generated.extraction_complete import Hint, Kind
from generated.extraction_fail import ReasonCode


def extract_pdf(data: bytes) -> ExtractedResult:
    try:
        reader = PdfReader(io.BytesIO(data))
    except Exception as exc:
        raise ExtractionError(ReasonCode.UNSUPPORTED_FILE, f"Invalid PDF: {exc}") from exc

    pages: list[str] = []
    hints: list[Hint] = []
    cursor = 0

    for page in reader.pages:
        raw = (page.extract_text() or "").strip()
        if not raw:
            continue
        if pages:
            cursor += 2  # "\n\n" separator between pages
        start = cursor
        end = start + len(raw)
        pages.append(raw)
        hints.append(Hint(kind=Kind.page, start=start, end=end))
        cursor = end

    plain = "\n\n".join(pages)
    if not plain.strip():
        raise ExtractionError(
            ReasonCode.EMPTY_TEXT,
            "PDF has no extractable text layer (scanned PDFs require OCR).",
        )

    return ExtractedResult(
        plain_text=plain,
        hints=hints,
        page_count=len(reader.pages),
        meta={"extractor": "pypdf", "nonEmptyPages": len(pages)},
    )
