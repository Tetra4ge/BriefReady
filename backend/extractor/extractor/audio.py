from __future__ import annotations

import httpx

from extractor.models import ExtractedResult, ExtractionError
from generated.extraction_complete import Hint, Kind, Speaker
from generated.extraction_fail import ReasonCode

GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
DEFAULT_WHISPER_MODEL = "whisper-large-v3-turbo"


def _speaker_from_mode(speaker_mode: str | None) -> Speaker:
    if speaker_mode == "client":
        return Speaker.client
    if speaker_mode == "you":
        return Speaker.you
    return Speaker.unknown


def extract_audio(
    data: bytes,
    filename: str,
    api_key: str | None,
    speaker_mode: str | None = None,
    client: httpx.Client | None = None,
) -> ExtractedResult:
    if not api_key:
        raise ExtractionError(
            ReasonCode.PROVIDER_UNAVAILABLE,
            "GROQ_API_KEY is not configured for audio transcription.",
        )

    speaker = _speaker_from_mode(speaker_mode)
    own_client = client is None
    http = client or httpx.Client(timeout=60.0)
    try:
        resp = http.post(
            GROQ_TRANSCRIPTION_URL,
            headers={"Authorization": f"Bearer {api_key}"},
            data={
                "model": DEFAULT_WHISPER_MODEL,
                "response_format": "verbose_json",
            },
            files={"file": (filename, data)},
        )
    except httpx.HTTPError as exc:
        raise ExtractionError(
            ReasonCode.PROVIDER_UNAVAILABLE,
            f"Audio provider unreachable: {exc}",
        ) from exc
    finally:
        if own_client:
            http.close()

    if resp.status_code >= 500 or resp.status_code == 429:
        raise ExtractionError(
            ReasonCode.PROVIDER_UNAVAILABLE,
            f"Audio provider returned {resp.status_code}.",
        )
    if resp.status_code >= 400:
        raise ExtractionError(
            ReasonCode.TRANSCRIPTION_FAILED,
            f"Audio transcription failed ({resp.status_code}).",
        )

    body = resp.json()
    segments = body.get("segments") or []
    utterances: list[str] = []
    hints: list[Hint] = []
    confidences: list[float] = []
    cursor = 0

    for seg in segments:
        text = str(seg.get("text") or "").strip()
        if not text:
            continue
        if utterances:
            cursor += 1
        start = cursor
        end = start + len(text)
        utterances.append(text)
        started_ms = int(float(seg.get("start", 0.0)) * 1000)
        ended_ms = int(float(seg.get("end", 0.0)) * 1000)
        avg_logprob = seg.get("avg_logprob")
        conf = max(0.0, min(1.0, 1.0 + float(avg_logprob))) if avg_logprob is not None else None
        if conf is not None:
            confidences.append(conf)
        hints.append(
            Hint(
                kind=Kind.utterance,
                start=start,
                end=end,
                speaker=speaker,
                startedMs=started_ms,
                endedMs=ended_ms,
                confidence=conf,
            )
        )
        cursor = end

    plain = "\n".join(utterances) if utterances else str(body.get("text") or "").strip()
    if not plain:
        raise ExtractionError(ReasonCode.EMPTY_TEXT, "No speech detected in audio.")

    avg_conf = sum(confidences) / len(confidences) if confidences else None
    return ExtractedResult(
        plain_text=plain,
        hints=hints,
        page_count=1,
        language=str(body.get("language") or "en")[:16],
        confidence=avg_conf,
        meta={
            "extractor": "groq-whisper",
            "model": DEFAULT_WHISPER_MODEL,
            "timestampMethod": "segment_bounds",
        },
    )
