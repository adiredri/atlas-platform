"""Lab 4 helper: measure retrieval before you put a language model on top of it.

A RAG answer can only be as good as the passages it was given. This module has a small lexical
retriever (TF-IDF style, no external packages) and the two metrics that matter first:

    recall@k  - did the passage that holds the answer appear in the top k results?
    MRR       - how high did it appear? (mean reciprocal rank)

The point of the lab is the method, not the retriever. A production system would use embeddings
or hybrid search, and the same function would score it, because `evaluate` accepts any retriever.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass

TOKEN = re.compile(r"[a-z0-9]+")
STOP = {"a", "an", "the", "of", "to", "is", "in", "and", "or", "for", "on", "be", "it", "that"}


def tokenize(text: str) -> list[str]:
    return [t for t in TOKEN.findall(text.lower()) if t not in STOP]


@dataclass
class Chunk:
    id: str
    title: str
    text: str


class TfIdfRetriever:
    def __init__(self, chunks: list[Chunk]):
        self.chunks = chunks
        self.tokens = {c.id: tokenize(f"{c.title} {c.title} {c.text}") for c in chunks}
        n = len(chunks)
        df: Counter[str] = Counter()
        for toks in self.tokens.values():
            df.update(set(toks))
        self.idf = {t: math.log((n + 1) / (d + 0.5)) + 1 for t, d in df.items()}

    def __call__(self, query: str, k: int = 3) -> list[str]:
        q = Counter(tokenize(query))
        scores: dict[str, float] = {}
        for chunk_id, toks in self.tokens.items():
            tf = Counter(toks)
            length = math.sqrt(len(toks)) or 1.0
            scores[chunk_id] = sum(self.idf.get(t, 0.0) * tf[t] * w for t, w in q.items()) / length
        ranked = sorted(scores, key=lambda cid: (-scores[cid], cid))
        return ranked[:k]


Retriever = Callable[[str, int], list[str]]


def recall_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    """1.0 if at least one relevant chunk is in the top k, else 0.0 (a hit rate per question)."""
    return 1.0 if relevant & set(retrieved[:k]) else 0.0


def reciprocal_rank(retrieved: list[str], relevant: set[str]) -> float:
    for rank, chunk_id in enumerate(retrieved, start=1):
        if chunk_id in relevant:
            return 1.0 / rank
    return 0.0


def evaluate(retriever: Retriever, golden: list[dict], k: int = 3) -> dict[str, float]:
    """Score a retriever on a golden set: [{"question": str, "relevant": [chunk ids]}]."""
    if not golden:
        raise ValueError("a golden set cannot be empty")
    recalls, rrs = [], []
    for item in golden:
        relevant = set(item["relevant"])
        retrieved = retriever(item["question"], max(k, 10))
        recalls.append(recall_at_k(retrieved, relevant, k))
        rrs.append(reciprocal_rank(retrieved, relevant))
    return {f"recall@{k}": sum(recalls) / len(recalls), "mrr": sum(rrs) / len(rrs), "n": len(golden)}


def unsupported_citations(answer_citations: list[str], retrieved: list[str]) -> list[str]:
    """Groundedness floor: every chunk id the answer cites must be one that was retrieved."""
    return [c for c in answer_citations if c not in set(retrieved)]
