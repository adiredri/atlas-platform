"""Lab 14 check: partitions, delivery semantics, idempotent apply, dead letters and watermark windows.

    python -m pytest course/labs/streaming/lab14_payment_stream/test_lab14.py -q

Point ATLAS_LAB14_DIR at the folder that holds your own mini_kafka.py and consumer.py.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
TARGET = Path(os.environ.get("ATLAS_LAB14_DIR") or HERE / "reference").resolve()
sys.path.insert(0, str(TARGET))

import consumer as cs
import mini_kafka as mk


def event(
    i: str, policy: str = "POL1", t: int = 0, amount: float = 100.0, kind: str = "premium.charged"
) -> dict:
    return {
        "event_id": i,
        "event_type": kind,
        "occurred_at": t,
        "amount": amount,
        "policy_id": policy,
    }


def fill(events: list[dict], partitions: int = 3) -> mk.Topic:
    topic = mk.Topic("payment-events", partitions)
    for e in events:
        topic.send(e["policy_id"], e)
    return topic


def test_one_key_always_lands_in_one_partition_in_write_order():
    topic = fill([event(f"e{i}", "POL1") for i in range(5)] + [event("x", "POL2")])
    parts = {r.partition for p in range(3) for r in topic.read(p, 0) if r.key == "POL1"}
    assert len(parts) == 1
    p = parts.pop()
    assert [r.value["event_id"] for r in topic.read(p, 0) if r.key == "POL1"] == [
        f"e{i}" for i in range(5)
    ]


def test_reading_does_not_delete_and_a_second_group_reads_everything():
    topic = fill([event(f"e{i}", f"POL{i}") for i in range(6)])
    a, b = mk.ConsumerGroup(topic, "a"), mk.ConsumerGroup(topic, "b")
    batch = a.poll()
    a.commit(batch)
    assert a.lag() == 0 and len(a.poll()) == 0
    assert len(b.poll()) == 6  # b has its own position, a's reading removed nothing


def test_at_least_once_crash_redelivers_and_a_naive_sink_double_counts():
    topic = fill([event("e1"), event("e2", "POL2")])
    group, dead, naive = mk.ConsumerGroup(topic), [], cs.Sink(idempotent=False)
    with pytest.raises(cs.Crash):
        cs.process_batch(group, naive, dead, crash="after_write")  # written, not committed
    assert group.lag() == 2
    cs.process_batch(group, naive, dead)  # the redelivery
    assert naive.count() == 4  # every event twice: this is what at-least-once does to a naive sink


def test_an_idempotent_sink_turns_at_least_once_into_exactly_once_in_effect():
    topic = fill([event("e1"), event("e2", "POL2")])
    group, dead, sink = mk.ConsumerGroup(topic), [], cs.Sink(idempotent=True)
    with pytest.raises(cs.Crash):
        cs.process_batch(group, sink, dead, crash="after_write")
    cs.process_batch(group, sink, dead)
    assert sink.count() == 2 and set(sink.rows) == {"e1", "e2"}


def test_at_most_once_loses_events_when_the_process_dies_after_the_commit():
    topic = fill([event("e1"), event("e2", "POL2")])
    group, dead, sink = mk.ConsumerGroup(topic), [], cs.Sink()
    with pytest.raises(cs.Crash):
        cs.process_batch(group, sink, dead, mode="at_most_once", crash="after_commit")
    assert group.lag() == 0 and sink.count() == 0  # committed, never written: silently lost


def test_a_poison_message_goes_to_the_dead_letter_list_and_the_batch_continues():
    bad = {"event_id": "e2", "policy_id": "POL2"}  # no amount, no type, no time
    topic = fill([event("e1"), bad, event("e3", "POL3")])
    group, dead, sink = mk.ConsumerGroup(topic), [], cs.Sink()
    cs.process_batch(group, sink, dead)
    assert set(sink.rows) == {"e1", "e3"} and len(dead) == 1 and group.lag() == 0


def test_a_new_group_replays_the_log_and_rebuilds_the_same_table():
    topic = fill([event(f"e{i}", f"POL{i % 3}") for i in range(9)])
    first, second = cs.Sink(), cs.Sink()
    cs.process_batch(mk.ConsumerGroup(topic, "live"), first, [])
    cs.process_batch(mk.ConsumerGroup(topic, "rebuild"), second, [])  # starts from offset 0
    assert first.rows == second.rows and first.count() == 9


def test_a_window_closes_only_when_the_watermark_passes_its_end():
    w = cs.WindowAggregator(window=3600, allowed_lateness=600)
    w.add(100, 10.0)
    w.add(3500, 5.0)
    assert not w.closed  # nothing has pushed the watermark past 3600
    w.add(3600 + 700, 1.0)  # watermark = 4300 - 600 = 3700 > 3600, so window 0 closes
    assert 0 in w.closed and w.closed[0] == {"count": 2, "amount": 15.0}


def test_an_event_inside_the_allowed_lateness_is_counted_and_one_beyond_it_is_dropped():
    w = cs.WindowAggregator(window=3600, allowed_lateness=600)
    w.add(3590, 5.0)
    w.add(3700, 1.0)  # watermark 3100: window 0 still open
    w.add(3000, 2.0)  # late but within tolerance
    assert w.open[0]["count"] == 2
    w.add(4400, 1.0)  # watermark 3800: window 0 closes
    w.add(100, 99.0)  # far too late for a closed window
    assert w.dropped_late == 1 and w.closed[0]["count"] == 2
