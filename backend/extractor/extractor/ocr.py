from __future__ import annotations

import io
from collections.abc import Callable

from PIL import Image, ImageOps

from extractor.models import ExtractedResult, ExtractionError
from generated.extraction_complete import Hint, Kind
from generated.extraction_fail import ReasonCode

OcrFn = Callable[[Image.Image], list[tuple[str, float]]]


def _preprocess_image(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data))
    gray = ImageOps.grayscale(img)
    w, h = gray.size
    if w < 1200:
        scale = max(2, int(1200 / max(w, 1)))
        gray = gray.resize((w * scale, h * scale), Image.Resampling.LANCZOS)
    return ImageOps.autocontrast(gray)


def extract_image_ocr(
    data: bytes,
    ocr_fn: OcrFn | None = None,
) -> ExtractedResult:
    try:
        processed = _preprocess_image(data)
    except Exception as exc:
        raise ExtractionError(ReasonCode.UNSUPPORTED_FILE, f"Invalid image: {exc}") from exc

    if ocr_fn is None:
        raise ExtractionError(
            ReasonCode.OCR_FAILED,
            "OCR engine is not configured on this worker.",
        )

    try:
        raw_lines = ocr_fn(processed)
    except ExtractionError:
        raise
    except Exception as exc:
        raise ExtractionError(ReasonCode.OCR_FAILED, f"OCR failed: {exc}") from exc

    lines: list[str] = []
    hints: list[Hint] = []
    confidences: list[float] = []
    cursor = 0

    for text, conf in raw_lines:
        clean = text.strip()
        if not clean:
            continue
        norm_conf = max(0.0, min(1.0, float(conf)))
        if lines:
            cursor += 1
        start = cursor
        end = start + len(clean)
        lines.append(clean)
        confidences.append(norm_conf)
        hints.append(Hint(kind=Kind.line, start=start, end=end, confidence=norm_conf))
        cursor = end

    plain = "\n".join(lines)
    if not plain.strip():
        raise ExtractionError(ReasonCode.OCR_FAILED, "No text detected in screenshot.")

    avg_conf = sum(confidences) / len(confidences) if confidences else None
    return ExtractedResult(
        plain_text=plain,
        hints=hints,
        page_count=1,
        confidence=avg_conf,
        meta={"extractor": "ocr", "provider": "tesseract", "lineCount": len(lines)},
    )
