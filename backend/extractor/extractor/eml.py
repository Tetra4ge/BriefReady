from __future__ import annotations

import html
import re
from email import policy
from email.parser import BytesParser

from extractor.models import ExtractedResult, ExtractionError
from generated.extraction_fail import ReasonCode

_TAG_RE = re.compile(r"<[^>]+>")
_QUOTED_HEADER_RE = re.compile(r"^On .+ wrote:\s*$")


def _strip_html(raw: str) -> str:
    text = re.sub(r"(?i)<br\s*/?>", "\n", raw)
    text = re.sub(r"(?i)</p\s*>", "\n", text)
    text = _TAG_RE.sub("", text)
    return html.unescape(text)


def _strip_quoted_replies(text: str) -> str:
    lines: list[str] = []
    for line in text.splitlines():
        if _QUOTED_HEADER_RE.match(line.strip()):
            break
        if line.lstrip().startswith(">"):
            continue
        lines.append(line)
    return "\n".join(lines).strip()


def extract_eml(data: bytes) -> ExtractedResult:
    try:
        msg = BytesParser(policy=policy.default).parsebytes(data)
    except Exception as exc:
        raise ExtractionError(ReasonCode.UNSUPPORTED_FILE, f"Invalid EML: {exc}") from exc

    plain_part: str | None = None
    html_part: str | None = None

    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_disposition() == "attachment":
                continue
            ctype = part.get_content_type()
            if ctype == "text/plain" and plain_part is None:
                plain_part = part.get_content()
            elif ctype == "text/html" and html_part is None:
                html_part = part.get_content()
    else:
        ctype = msg.get_content_type()
        content = msg.get_content()
        if ctype == "text/html":
            html_part = str(content)
        else:
            plain_part = str(content)

    raw_body = plain_part if plain_part is not None else (_strip_html(html_part) if html_part else "")
    body = _strip_quoted_replies(raw_body)
    if not body:
        raise ExtractionError(ReasonCode.EMPTY_TEXT, "Email has no readable body.")

    return ExtractedResult(
        plain_text=body,
        hints=[],
        page_count=1,
        meta={
            "extractor": "stdlib-email",
            "subject": str(msg.get("subject") or ""),
            "from": str(msg.get("from") or ""),
            "date": str(msg.get("date") or ""),
        },
    )
