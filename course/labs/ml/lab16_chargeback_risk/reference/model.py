"""A baseline rule, a tiny scored model and honest metrics (lab 16 reference solution)."""

from __future__ import annotations

from features import HIGH_RISK_THRESHOLD


def baseline_predict(X: list[dict]) -> list[int]:
    """The rule the Gold mart already uses, applied to the last 3 months."""
    return [int(x["rate_3m"] > HIGH_RISK_THRESHOLD) for x in X]


def score(x: dict) -> float:
    """Current rate plus the part of its recent rise. Higher means riskier."""
    return x["rate_3m"] + 0.5 * max(x["rate_3m"] - x["rate_prev3"], 0.0)


def precision_recall(y_true: list[int], y_pred: list[int]) -> tuple[float, float]:
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    return precision, recall


def best_threshold(scores: list[float], y_true: list[int], cost_fp: float, cost_fn: float) -> float:
    """The threshold that minimises total cost on the training data (ties: the higher one)."""
    best, best_cost = None, float("inf")
    for t in sorted(set(scores)):
        cost = 0.0
        for s, y in zip(scores, y_true):
            pred = int(s >= t)
            if pred == 1 and y == 0:
                cost += cost_fp
            elif pred == 0 and y == 1:
                cost += cost_fn
        if cost <= best_cost:
            best, best_cost = t, cost
    return best
