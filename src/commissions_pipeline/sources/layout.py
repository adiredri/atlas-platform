"""Where each source system drops its files inside the landing volume.

One module owns the layout so the simulator (producer), the arrival sensor and the
ingestion tasks (consumers) can never disagree about a path.

    <landing>/raw/<table>/ingest_month=YYYY-MM/...    policy admin + finance, historical seed
    <landing>/raw/<table>/ingest_date=YYYY-MM-DD/...  policy admin + finance, daily drops
    <landing>/payment_gateway/date=YYYY-MM-DD/        premium collection events (JSON Lines)
    <landing>/crm_cdc/date=YYYY-MM-DD/                agent CRM change feed (Debezium-style)
    <landing>/fx_vendor/date=YYYY-MM-DD/              treasury FX file (business days only)
    <landing>/_checkpoints/<source>/                  streaming checkpoints (Auto Loader)

Every delivery ends with an empty ``_SUCCESS`` marker written *last*. A consumer treats a
folder without the marker as "still being written" (see ADR 0012, "atomic delivery").
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

SUCCESS_MARKER = "_SUCCESS"

# FX: every amount is reported in USD; these are the currencies customers pay in.
BASE_CURRENCY = "USD"
QUOTE_CURRENCIES = ("EUR", "GBP", "ILS")


@dataclass(frozen=True)
class Source:
    name: str
    system: str
    critical: bool  # a missing critical delivery fails the daily run; others only warn
    folder: str  # relative to the landing root; {d} is the ISO run date

    def delivery_dir(self, landing: str, run_date: date) -> str:
        return f"{landing.rstrip('/')}/{self.folder.format(d=run_date.isoformat())}"

    def marker(self, landing: str, run_date: date) -> str:
        return f"{self.delivery_dir(landing, run_date)}/{SUCCESS_MARKER}"


POLICY_ADMIN = Source(
    "policy_admin", "Policy Admin System (CSV extract)", True, "raw/policies/ingest_date={d}"
)
PAYMENT_GATEWAY = Source(
    "payment_gateway", "Payments gateway (JSON events)", True, "payment_gateway/date={d}"
)
CRM_CDC = Source("crm_cdc", "Agent CRM (CDC feed)", False, "crm_cdc/date={d}")
FX_VENDOR = Source("fx_vendor", "Treasury FX vendor (file)", False, "fx_vendor/date={d}")

SOURCES = (POLICY_ADMIN, PAYMENT_GATEWAY, CRM_CDC, FX_VENDOR)


def raw_dir(landing: str) -> str:
    return f"{landing.rstrip('/')}/raw"


def stream_root(landing: str, source: Source) -> str:
    """Folder an Auto Loader stream watches: the parent of all of a source's daily folders."""
    return f"{landing.rstrip('/')}/{source.folder.split('/')[0]}"


def checkpoint_dir(landing: str, name: str) -> str:
    return f"{landing.rstrip('/')}/_checkpoints/{name}"
