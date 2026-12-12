from __future__ import annotations

import io
import json
from unittest.mock import MagicMock

import httpx
import pytest
from docx import Document
from PIL import Image
from pypdf import PdfWriter

from extractor.audio import extract_audio
from extractor.consumer import handle_source_created
from extractor.docx_reader import extract_docx
from extractor.eml import extract_eml
from extractor.models import ExtractionError
from extractor.ocr import extract_image_ocr
from extractor.pdf import extract_pdf
from extractor.whatsapp import extract_whatsapp
from generated.extraction_complete import Kind, Speaker
from generated.extraction_fail import ReasonCode


def _make_docx_bytes(paragraphs: list[str]) -> bytes:
    doc = Document()
    for p in paragraphs:
        doc.add_paragraph(p)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_blank_pdf_bytes() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_docx_extracts_paragraphs_with_hints() -> None:
    data = _make_docx_bytes(["Project brief: Bakery website", "Need 5 pages by 15 Jan."])
    res = extract_docx(data)
    assert res.plain_text == "Project brief: Bakery website\nNeed 5 pages by 15 Jan."
    assert len(res.hints) == 2
    assert res.hints[0].kind == Kind.paragraph
    assert res.plain_text[res.hints[0].start : res.hints[0].end] == "Project brief: Bakery website"
    assert res.plain_text[res.hints[1].start : res.hints[1].end] == "Need 5 pages by 15 Jan."


def test_blank_pdf_raises_empty_text() -> None:
    with pytest.raises(ExtractionError) as exc:
        extract_pdf(_make_blank_pdf_bytes())
    assert exc.value.reason_code == ReasonCode.EMPTY_TEXT


def test_eml_strips_quoted_replies_and_keeps_metadata() -> None:
    eml = (
        b"From: Meera <meera@example.test>\r\n"
        b"Subject: Website quote\r\n"
        b"Date: Fri, 11 Dec 2026 10:00:00 +0530\r\n"
        b"Content-Type: text/plain; charset=utf-8\r\n\r\n"
        b"Hi, we need an e-commerce store.\r\n"
        b"Budget is 50k.\r\n\r\n"
        b"On Thu, 10 Dec 2026 Rahul wrote:\r\n"
        b"> Can you send your requirements?\r\n"
    )
    res = extract_eml(eml)
    assert "e-commerce store" in res.plain_text
    assert "Can you send your requirements?" not in res.plain_text
    assert res.meta["subject"] == "Website quote"
    assert "meera@example.test" in res.meta["from"]


def test_whatsapp_android_and_ios_skips_system_and_maps_speakers() -> None:
    android = (
        "12/12/2026, 21:04 - Messages and calls are end-to-end encrypted.\n"
        "12/12/2026, 21:05 - Meera: Hi, need a bakery site\n"
        "with online menu\n"
        "12/12/2026, 21:06 - Meera: <Media omitted>\n"
        "12/12/2026, 21:07 - Rahul: Sure, what is your deadline?\n"
    )
    res = extract_whatsapp(android, client_sender="Meera")
    assert len(res.hints) == 2
    assert res.hints[0].speaker == Speaker.client
    assert res.hints[1].speaker == Speaker.you
    assert "with online menu" in res.plain_text[res.hints[0].start : res.hints[0].end]
    assert "encrypted" not in res.plain_text

    ios = (
        "[12/12/26, 9:05:10 PM] Meera: Need mobile app\n"
        "[12/12/26, 9:06:00 PM] Rahul: Got it\n"
    )
    res_ios = extract_whatsapp(ios, client_sender="Meera")
    assert len(res_ios.hints) == 2
    assert res_ios.hints[0].speaker == Speaker.client
    assert res_ios.hints[1].speaker == Speaker.you


def test_ocr_normalises_confidence() -> None:
    img = Image.new("RGB", (100, 40), color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")

    res = extract_image_ocr(
        buf.getvalue(),
        ocr_fn=lambda _im: [("Need 4 pages", 0.85), ("Deadline 20 Jan", 0.95)],
    )
    assert res.plain_text == "Need 4 pages\nDeadline 20 Jan"
    assert res.confidence == pytest.approx(0.9)
    assert len(res.hints) == 2
    assert res.hints[0].kind == Kind.line


def test_audio_transcription_with_mocked_http() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "language": "en",
                "segments": [
                    {"start": 0.0, "end": 2.5, "text": "Need a booking site.", "avg_logprob": -0.1},
                    {"start": 2.5, "end": 5.0, "text": "Launch in January.", "avg_logprob": -0.2},
                ],
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    res = extract_audio(b"fake-audio", "note.webm", api_key="test-key", speaker_mode="client", client=client)
    assert len(res.hints) == 2
    assert res.hints[0].kind == Kind.utterance
    assert res.hints[0].speaker == Speaker.client
    assert res.hints[0].startedMs == 0
    assert res.hints[0].endedMs == 2500
    assert res.hints[1].startedMs == 2500


def test_consumer_ignores_plain_messages_and_handles_file_sources(monkeypatch: pytest.MonkeyPatch) -> None:
    api = MagicMock()
    msg_envelope = json.dumps({
        "event_id": "11111111-1111-1111-1111-111111111111",
        "event_type": "source.created",
        "schema_version": 1,
        "project_id": "22222222-2222-2222-2222-222222222222",
        "workspace_id": "33333333-3333-3333-3333-333333333333",
        "occurred_at": "2026-12-12T10:00:00Z",
        "actor": {"kind": "user", "id": "u1"},
        "trace_parent": "",
        "payload": {
            "sourceId": "44444444-4444-4444-4444-444444444444",
            "kind": "message",
            "author": "client",
        },
    }).encode("utf-8")

    assert handle_source_created(
        msg_envelope,
        api=api,
        supabase_url="http://127.0.0.1:54321",
        supabase_secret_key="sec",
    ) is False
    api.begin_extraction.assert_not_called()

    docx_bytes = _make_docx_bytes(["Scope: 3 pages"])
    monkeypatch.setattr("extractor.consumer.download_storage_object", lambda *_a, **_kw: docx_bytes)
    api.begin_extraction.return_value = {
        "id": "44444444-4444-4444-4444-444444444444",
        "kind": "file",
        "fileName": "brief.docx",
        "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "storagePath": "ws/proj/brief.docx",
        "extractionMeta": {},
    }
    file_envelope = msg_envelope.replace(b'"message"', b'"file"')
    assert handle_source_created(
        file_envelope,
        api=api,
        supabase_url="http://127.0.0.1:54321",
        supabase_secret_key="sec",
    ) is True
    api.complete_extraction.assert_called_once()
