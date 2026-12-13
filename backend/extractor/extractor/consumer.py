from __future__ import annotations

import json
import os
import signal
import sys
from typing import Any

import httpx
from kafka import KafkaConsumer

from extractor.models import ExtractionError
from extractor.router import extract_source_bytes
from generated.event_envelope import Model as EventEnvelope
from generated.extraction_fail import ReasonCode
from generated.source_created import Model as SourceCreated

SUPPORTED_KINDS = {"file", "voice_note", "email"}


class InternalApiClient:
    def __init__(self, base_url: str, secret: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.headers = {"x-internal-secret": secret}
        self.http = httpx.Client(timeout=30.0)

    def begin_extraction(self, source_id: str) -> dict[str, Any] | None:
        resp = self.http.post(
            f"{self.base_url}/v1/internal/sources/{source_id}/begin-extraction",
            headers=self.headers,
        )
        if resp.status_code == 409:
            return None
        resp.raise_for_status()
        return resp.json()

    def complete_extraction(self, source_id: str, payload: dict[str, Any]) -> None:
        resp = self.http.post(
            f"{self.base_url}/v1/internal/sources/{source_id}/complete-extraction",
            headers=self.headers,
            json=payload,
        )
        resp.raise_for_status()

    def fail_extraction(
        self, source_id: str, reason_code: ReasonCode, message: str
    ) -> None:
        resp = self.http.post(
            f"{self.base_url}/v1/internal/sources/{source_id}/fail-extraction",
            headers=self.headers,
            json={"reasonCode": reason_code.value, "message": message[:500]},
        )
        resp.raise_for_status()

    def close(self) -> None:
        self.http.close()


def download_storage_object(
    supabase_url: str,
    service_key: str,
    storage_path: str,
    client: httpx.Client | None = None,
) -> bytes:
    url = f"{supabase_url.rstrip('/')}/storage/v1/object/uploads/{storage_path.lstrip('/')}"
    own = client is None
    http = client or httpx.Client(timeout=30.0)
    try:
        resp = http.get(
            url,
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
            },
        )
        resp.raise_for_status()
        return resp.content
    finally:
        if own:
            http.close()


def handle_source_created(
    raw_value: bytes,
    *,
    api: InternalApiClient,
    supabase_url: str,
    supabase_secret_key: str,
    groq_api_key: str | None = None,
) -> bool:
    envelope = EventEnvelope.model_validate_json(raw_value)
    if envelope.event_type != "source.created":
        return False

    created = SourceCreated.model_validate(envelope.payload)
    if created.kind.value not in SUPPORTED_KINDS:
        return False

    source_id = str(created.sourceId)
    source = api.begin_extraction(source_id)
    if source is None:
        return False

    try:
        storage_path = source.get("storagePath")
        if not storage_path:
            raise ExtractionError(
                ReasonCode.UNSUPPORTED_FILE, "Source has no storagePath."
            )
        data = download_storage_object(supabase_url, supabase_secret_key, storage_path)
        result = extract_source_bytes(
            data=data,
            kind=source["kind"],
            file_name=source.get("fileName"),
            mime_type=source.get("mimeType"),
            extraction_meta=source.get("extractionMeta") or {},
            groq_api_key=groq_api_key,
        )
        contract = result.to_contract()
        api.complete_extraction(source_id, contract.model_dump(mode="json"))
        return True
    except ExtractionError as exc:
        api.fail_extraction(source_id, exc.reason_code, exc.message)
        return False
    except Exception as exc:  # noqa: BLE001
        api.fail_extraction(source_id, ReasonCode.PROVIDER_UNAVAILABLE, str(exc))
        return False


def broker_list(raw: str) -> list[str]:
    """Split the broker list; pin "localhost" to IPv4 (kafka-python-ng fails on ::1)."""
    brokers = [b.strip() for b in raw.split(",") if b.strip()]
    if not brokers:
        brokers = ["localhost:19092"]
    return [
        "127.0.0.1" + b[len("localhost") :] if b.startswith("localhost") else b
        for b in brokers
    ]


def pin_localhost_to_ipv4() -> None:
    """The broker advertises localhost:19092; kafka-python-ng breaks when it resolves to ::1."""
    import socket

    original = socket.getaddrinfo

    def getaddrinfo(host: Any, *args: Any, **kwargs: Any) -> Any:
        if host == "localhost":
            host = "127.0.0.1"
        return original(host, *args, **kwargs)

    socket.getaddrinfo = getaddrinfo  # type: ignore[assignment]


def main() -> None:
    pin_localhost_to_ipv4()
    brokers = broker_list(os.environ.get("KAFKA_BROKERS", "localhost:19092"))
    api_url = os.environ.get("INTERNAL_API_URL", "http://127.0.0.1:4000")
    api_secret = os.environ.get("INTERNAL_API_SECRET", "dev-internal-secret")
    supabase_url = os.environ.get("SUPABASE_URL", "http://127.0.0.1:54321")
    supabase_key = os.environ.get("SUPABASE_SECRET_KEY", "")
    groq_key = os.environ.get("GROQ_API_KEY")

    api = InternalApiClient(api_url, api_secret)
    consumer = KafkaConsumer(
        "br.sources",
        bootstrap_servers=brokers,
        group_id="python-extractor",
        enable_auto_commit=False,
        auto_offset_reset="earliest",
    )

    running = True

    def _stop(_sig: int, _frame: Any) -> None:
        nonlocal running
        running = False

    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)

    print("[extractor] listening on br.sources", file=sys.stderr)
    try:
        while running:
            records = consumer.poll(timeout_ms=500)
            for msgs in records.values():
                for msg in msgs:
                    if msg.value:
                        try:
                            handle_source_created(
                                msg.value,
                                api=api,
                                supabase_url=supabase_url,
                                supabase_secret_key=supabase_key,
                                groq_api_key=groq_key,
                            )
                        except json.JSONDecodeError:
                            pass
                    consumer.commit()
    finally:
        consumer.close()
        api.close()


if __name__ == "__main__":
    main()
