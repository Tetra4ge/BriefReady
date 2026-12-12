from __future__ import annotations

import re

from extractor.models import ExtractedResult, ExtractionError
from generated.extraction_complete import Hint, Kind, Speaker
from generated.extraction_fail import ReasonCode

# Android: "12/12/2026, 21:04 - Meera: Hi, need a site" or "12/12/26, 9:04 pm - Meera: ..."
_ANDROID_RE = re.compile(
    r"^(\d{1,2}/\d{1,2}/\d{2,4},\s*\d{1,2}:\d{2}(?:\s*[ap]m)?)\s*-\s*([^:]+?):\s*(.*)$",
    re.IGNORECASE,
)
# iOS: "[12/12/26, 9:04:12 PM] Meera: Hi, need a site"
_IOS_RE = re.compile(
    r"^\[(\d{1,2}/\d{1,2}/\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)\]\s*([^:]+?):\s*(.*)$",
    re.IGNORECASE,
)
_SYSTEM_LINES = (
    "messages and calls are end-to-end encrypted",
    "<media omitted>",
    "image omitted",
    "video omitted",
    "audio omitted",
    "sticker omitted",
    "document omitted",
    "this message was deleted",
)


def _is_system(text: str) -> bool:
    low = text.strip().lower()
    return any(s in low for s in _SYSTEM_LINES)


def extract_whatsapp(text: str, client_sender: str | None = None) -> ExtractedResult:
    messages: list[tuple[str, str, str]] = []  # (timestamp, sender, body)

    for raw_line in text.splitlines():
        line = raw_line.strip("\r")
        if not line.strip():
            continue
        m = _ANDROID_RE.match(line) or _IOS_RE.match(line)
        if m:
            ts, sender, body = m.group(1).strip(), m.group(2).strip(), m.group(3).strip()
            if _is_system(body):
                continue
            messages.append((ts, sender, body))
        elif messages:
            if _is_system(line):
                continue
            ts, sender, prev = messages[-1]
            messages[-1] = (ts, sender, f"{prev}\n{line.strip()}")

    if not messages:
        raise ExtractionError(
            ReasonCode.EMPTY_TEXT,
            "No WhatsApp messages found in export.",
        )

    client_norm = client_sender.strip().lower() if client_sender else None
    lines_out: list[str] = []
    hints: list[Hint] = []
    cursor = 0

    for _ts, sender, body in messages:
        if lines_out:
            cursor += 1
        start = cursor
        end = start + len(body)
        lines_out.append(body)
        speaker = (
            Speaker.client
            if client_norm and sender.lower() == client_norm
            else (Speaker.you if client_norm else Speaker.unknown)
        )
        hints.append(Hint(kind=Kind.message, start=start, end=end, speaker=speaker))
        cursor = end

    plain = "\n".join(lines_out)
    return ExtractedResult(
        plain_text=plain,
        hints=hints,
        page_count=1,
        meta={
            "extractor": "whatsapp-export",
            "messageCount": len(messages),
            "clientSender": client_sender,
        },
    )
