from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from generated.extraction_complete import Hint
from generated.extraction_complete import Model as ExtractionComplete
from generated.extraction_fail import ReasonCode

MAX_PLAIN_TEXT_CHARS = 200_000


class ExtractionError(Exception):
    def __init__(self, reason_code: ReasonCode, message: str = "") -> None:
        super().__init__(message or reason_code.value)
        self.reason_code = reason_code
        self.message = message or reason_code.value


@dataclass
class ExtractedResult:
    plain_text: str
    hints: list[Hint] = field(default_factory=list)
    page_count: int = 0
    language: str = "en"
    confidence: float | None = None
    meta: dict[str, Any] = field(default_factory=dict)

    def to_contract(self) -> ExtractionComplete:
        if not self.plain_text.strip():
            raise ExtractionError(ReasonCode.EMPTY_TEXT, "No readable text found.")
        if len(self.plain_text) > MAX_PLAIN_TEXT_CHARS:
            raise ExtractionError(
                ReasonCode.TOO_LONG,
                f"Extracted text exceeds {MAX_PLAIN_TEXT_CHARS} characters.",
            )
        return ExtractionComplete(
            plainText=self.plain_text,
            hints=self.hints,
            pageCount=self.page_count,
            language=self.language,
            confidence=self.confidence,
            meta=self.meta,
        )
