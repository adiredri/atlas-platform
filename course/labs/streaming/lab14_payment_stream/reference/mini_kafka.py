"""A tiny in-memory event log with Kafka's moving parts: topic, partitions, offsets, consumer group.

Teaching model only. It has no network, no retention and no rebalancing. What it keeps faithfully:
order is guaranteed inside one partition only, the key picks the partition, reading does not delete,
and a consumer group remembers its position as a committed offset per partition.
"""

from __future__ import annotations

import zlib
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Record:
    partition: int
    offset: int
    key: str
    value: dict


class Topic:
    def __init__(self, name: str, partitions: int = 3):
        self.name = name
        self._log: list[list[Record]] = [[] for _ in range(partitions)]

    @property
    def partitions(self) -> int:
        return len(self._log)

    def partition_for(self, key: str) -> int:
        return zlib.crc32(key.encode()) % self.partitions  # stable across runs, unlike hash()

    def send(self, key: str, value: dict) -> Record:
        p = self.partition_for(key)
        rec = Record(p, len(self._log[p]), key, value)
        self._log[p].append(rec)
        return rec

    def read(self, partition: int, offset: int, max_records: int = 100) -> list[Record]:
        return self._log[partition][offset : offset + max_records]  # reading never deletes

    def end_offsets(self) -> list[int]:
        return [len(p) for p in self._log]


@dataclass
class ConsumerGroup:
    topic: Topic
    name: str = "group"
    committed: dict[int, int] = field(default_factory=dict)  # partition -> next offset to read

    def position(self, partition: int) -> int:
        return self.committed.get(partition, 0)

    def poll(self, max_records: int = 100) -> list[Record]:
        """Records after the committed position, partition by partition. Does NOT move the position."""
        out: list[Record] = []
        for p in range(self.topic.partitions):
            out += self.topic.read(p, self.position(p), max_records)
        return out

    def commit(self, records: list[Record]) -> None:
        for r in records:
            self.committed[r.partition] = max(self.committed.get(r.partition, 0), r.offset + 1)

    def lag(self) -> int:
        return sum(end - self.position(p) for p, end in enumerate(self.topic.end_offsets()))
