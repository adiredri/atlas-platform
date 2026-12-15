"""Lab 16 check: features have no leakage, the split is clean, metrics are honest.

    python -m pytest course/labs/ml/lab16_chargeback_risk/test_lab16.py -q

Point ATLAS_LAB16_DIR at the folder that holds your own features.py and model.py.
The data (reference/agent_months.csv) is synthetic.
"""

from __future__ import annotations

import copy
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = Path(os.environ.get("ATLAS_LAB16_DIR") or HERE / "reference").resolve()
sys.path.insert(0, str(TARGET))

import features as ft
import model as md

ROWS = ft.load(HERE / "reference" / "agent_months.csv")
MONTHS = ft.months_sorted(ROWS)


def test_features_ignore_everything_after_the_cutoff():
    cutoff = MONTHS[9]
    before = ft.build_features(ROWS, cutoff)
    tampered = copy.deepcopy(ROWS)
    for r in tampered:
        if ft.month_index(r["month"]) > ft.month_index(cutoff):
            r["cb"] *= 100  # a future change must not move a past feature
    assert ft.build_features(tampered, cutoff) == before


def test_labels_look_only_at_the_horizon_after_the_cutoff():
    cutoff = MONTHS[8]
    labels = ft.build_labels(ROWS, cutoff)
    tampered = copy.deepcopy(ROWS)
    for r in tampered:
        if ft.month_index(r["month"]) <= ft.month_index(cutoff):
            r["cb"] *= 100  # the past must not move a future label
    assert ft.build_labels(tampered, cutoff) == labels


def test_time_split_has_a_purge_gap_and_no_overlap():
    train, test = ft.time_split(MONTHS, n_test=3)
    assert train and len(test) == 3
    assert max(map(ft.month_index, train)) + ft.HORIZON < min(map(ft.month_index, test))
    assert not set(train) & set(test)


def test_the_positive_class_is_rare_so_accuracy_is_misleading():
    train, _ = ft.time_split(MONTHS, n_test=3)
    _, y = ft.dataset(ROWS, train)
    positive_share = sum(y) / len(y)
    assert 0.02 < positive_share < 0.35
    always_no = 1 - positive_share  # accuracy of a model that never raises an alarm
    assert always_no > 0.65
    assert md.precision_recall(y, [0] * len(y)) == (0.0, 0.0)  # but it finds nothing


def test_precision_and_recall_on_a_hand_example():
    y = [1, 1, 1, 0, 0, 0, 0, 0]
    p = [1, 1, 0, 1, 0, 0, 0, 0]
    precision, recall = md.precision_recall(y, p)
    assert precision == 2 / 3 and recall == 2 / 3


def test_threshold_follows_the_cost_of_each_kind_of_mistake():
    scores = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
    y = [0, 0, 1, 0, 1, 1]
    strict = md.best_threshold(scores, y, cost_fp=10, cost_fn=1)  # a false alarm is expensive
    lenient = md.best_threshold(scores, y, cost_fp=1, cost_fn=10)  # a miss is expensive
    assert strict > lenient


def test_the_model_is_judged_on_the_test_period_against_the_baseline():
    train, test = ft.time_split(MONTHS, n_test=3)
    Xtr, ytr = ft.dataset(ROWS, train)
    Xte, yte = ft.dataset(ROWS, test)
    t = md.best_threshold([md.score(x) for x in Xtr], ytr, cost_fp=1, cost_fn=5)
    model_pred = [int(md.score(x) >= t) for x in Xte]
    base_pred = md.baseline_predict(Xte)
    _, model_recall = md.precision_recall(yte, model_pred)
    _, base_recall = md.precision_recall(yte, base_pred)
    assert model_recall >= base_recall  # it must at least catch what the rule catches
