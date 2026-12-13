from extractor.consumer import broker_list


def test_localhost_is_pinned_to_ipv4():
    # kafka-python-ng fails on macOS when "localhost" resolves to ::1 first.
    assert broker_list("localhost:19092, 10.0.0.5:9092") == [
        "127.0.0.1:19092",
        "10.0.0.5:9092",
    ]


def test_empty_entries_are_dropped_and_default_is_used():
    assert broker_list("") == ["127.0.0.1:19092"]
    assert broker_list(" ,a:1,") == ["a:1"]


def test_broker_advertising_localhost_resolves_to_ipv4():
    import socket

    from extractor.consumer import pin_localhost_to_ipv4

    pin_localhost_to_ipv4()
    families = {info[0] for info in socket.getaddrinfo("localhost", 19092)}
    assert families == {socket.AF_INET}
