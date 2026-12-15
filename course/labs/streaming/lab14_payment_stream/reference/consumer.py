"""Consumers for the lab: idempotent apply, delivery modes, a dead-letter list and watermark windows."""

from __future__ import annotations

from dataclasses import dataclass, field

from mini_kafka import ConsumerGroup

REQUIRED = ("event_id", "event_type", "occurred_at", "amount")


class Crash(Exception):
    """Simulates the process dying at a chosen moment."""


@dataclass
class Sink:
    """The Silver table. `idempotent=True` ignores an event_id it has already stored."""

    idempotent: bool = True
    rows: dict[str, dict] = field(default_factory=dict)
    appended: list[dict] = field(default_factory=list)

    def apply(self, event: dict) -> bool:
        if self.idempotent:
            if event["event_id"] in self.rows:
                return False  # a redelivery is a no-op: the first version is the truth
            self.rows[event["event_id"]] = event
            return True
        self.appended.append(event)  # a naive sink counts every delivery
        return True

    def count(self) -> int:
        return len(self.rows) if self.idempotent else len(self.appended)


def process_batch(
    group: ConsumerGroup,
    sink: Sink,
    dead_letters: list[dict],
    mode: str = "at_least_once",
    crash: str | None = None,
) -> int:
    """Read one batch, write it, commit. `mode` decides the order of write and commit.

    at_least_once: write first, commit after. A crash in between means a redelivery.
    at_most_once:  commit first, write after. A crash in between means a lost event.
    crash: None, "after_write" (before the commit) or "after_commit" (before the write).
    """
    batch = group.poll()
    if mode == "at_most_once":
        group.commit(batch)
        if crash == "after_commit":
            raise Crash()
    n = 0
    for rec in batch:
        if not all(k in rec.value for k in REQUIRED):
            dead_letters.append({"record": rec, "reason": "missing required field"})
            continue  # a poison message must never stop the stream
        n += int(sink.apply(rec.value))
    if mode == "at_least_once":
        if crash == "after_write":
            raise Crash()
        group.commit(batch)
    return n


@dataclass
class WindowAggregator:
    """Tumbling windows on event time. A window closes when the watermark passes its end.

    watermark = max event time seen - allowed_lateness. An event for an already closed window is
    counted in `dropped_late` and never changes a published result.
    """

    window: int = 3600  # seconds
    allowed_lateness: int = 600
    open: dict[int, dict] = field(default_factory=dict)
    closed: dict[int, dict] = field(default_factory=dict)
    max_event_time: int = 0
    dropped_late: int = 0

    @property
    def watermark(self) -> int:
        return self.max_event_time - self.allowed_lateness

    def _start(self, t: int) -> int:
        return t - t % self.window

    def add(self, event_time: int, amount: float) -> None:
        start = self._start(event_time)
        if start in self.closed:
            self.dropped_late += 1
            return
        agg = self.open.setdefault(start, {"count": 0, "amount": 0.0})
        agg["count"] += 1
        agg["amount"] = round(agg["amount"] + amount, 2)
        self.max_event_time = max(self.max_event_time, event_time)
        for s in sorted(self.open):
            if s + self.window <= self.watermark:  # the window ended before the watermark
                self.closed[s] = self.open.pop(s)
