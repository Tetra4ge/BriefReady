from __future__ import annotations

from pathlib import PurePosixPath
from typing import Any

from extractor.audio import extract_audio
from extractor.docx_reader import extract_docx
from extractor.eml import extract_eml
from extractor.models import ExtractedResult, ExtractionError
from extractor.ocr import OcrFn, extract_image_ocr
from extractor.pdf import extract_pdf
from extractor.whatsapp import extract_whatsapp
from generated.extraction_fail import ReasonCode

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".ogg", ".webm"}


def extract_source_bytes(
    *,
    data: bytes,
    kind: str,
    file_name: str | None = None,
    mime_type: str | None = None,
    extraction_meta: dict[str, Any] | None = None,
    groq_api_key: str | None = None,
    ocr_fn: OcrFn | None = None,
) -> ExtractedResult:
    meta = extraction_meta or {}
    ext = PurePosixPath(file_name or "").suffix.lower()
    mime = (mime_type or "").lower()

    if kind == "voice_note" or ext in AUDIO_EXTS or mime.startswith("audio/"):
        return extract_audio(
            data,
            file_name or "audio.webm",
            api_key=groq_api_key,
            speaker_mode=meta.get("speakerMode"),
        )

    if kind == "email" or ext == ".eml" or mime == "message/rfc822":
        return extract_eml(data)

    if ext == ".pdf" or mime == "application/pdf":
        return extract_pdf(data)

    if (
        ext == ".docx"
        or mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ):
        return extract_docx(data)

    if ext in IMAGE_EXTS or mime.startswith("image/"):
        return extract_image_ocr(data, ocr_fn=ocr_fn)

    if ext == ".txt" or mime.startswith("text/"):
        text = data.decode("utf-8", errors="replace")
        return extract_whatsapp(text, client_sender=meta.get("clientSender"))

    raise ExtractionError(
        ReasonCode.UNSUPPORTED_FILE,
        f"Unsupported file type: {file_name or mime_type or kind}",
    )
