# מה הקובץ: שערי חליפין משני ספקים, עם ניסיונות חוזרים וגיבוי (failover).
# למה הוא כאן: כל גביה במטבע זר צריכה שער דולר של אותו יום.
# מה נכנס: קובץ של ספק הגזברות (ראשי) ו-API ציבורי של הבנק האירופי (גיבוי).
# מה יוצא: טבלת fx_rates ב-Bronze. אם השער ישן מדי, המשימה נכשלת בכוונה.

"""Bronze fx_rates: exchange rates from two providers, with retries and failover.

Premiums are collected in EUR, GBP and ILS but reported in USD, so every collection needs
the USD rate of its day. Reference data like this usually has more than one provider:

1. **Treasury vendor file** (primary, the rate finance books with). Delivered as a file on
   business days only. Ingested incrementally: files already in Bronze are skipped.
2. **ECB rates over a public REST API** (secondary, an independent cross-check, and the
   fallback when the vendor file is missing). Called with a timeout, retried with
   exponential backoff + jitter on transient errors (timeouts, 429, 5xx), never retried on a
   permanent error (4xx). Databricks Free Edition restricts outbound internet, so this call
   is *expected* to fail there; the task logs it and carries on.

There are no carry-forward rows here. Weekends and holidays simply have no rate, and Silver
does an as-of join (latest rate on or before the day). What this task does enforce is a
**staleness limit**: if the newest available rate for the run date is older than
``--max-stale-days`` the task fails, because converting with a week-old rate silently is
worse than a red task in the morning (ADR 0014).
"""

from __future__ import annotations

import argparse
import json
import random
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from pyspark.sql import SparkSession
from pyspark.sql import functions as F

from commissions_pipeline.dq.expectations import RUN_ID
from commissions_pipeline.sources.layout import BASE_CURRENCY, FX_VENDOR, QUOTE_CURRENCIES, SUCCESS_MARKER, stream_root
from commissions_pipeline.utils.delta_helpers import table_exists, write_delta
from commissions_pipeline.utils.spark_session import get_spark
from commissions_pipeline.utils.tables import read_delta, table_ref

# שם הטבלה, כתובת ה-API ומבנה העמודות.
TABLE = "fx_rates"
API_URL = "https://api.frankfurter.dev/v1/{day}?base={base}&symbols={symbols}"
SCHEMA = (
    "rate_date date, base_currency string, quote_currency string, rate double, "
    "provider string, published_date date, _source_file string, _ingested_at timestamp, "
    "_ingest_run_id string"
)


# שגיאה שאין טעם לנסות שוב אחריה (למשל בקשה שגויה).
class PermanentError(Exception):
    """An error a retry can't fix (bad request, unknown date): fail fast."""


# קריאת HTTP עם timeout (זמן המתנה מרבי).
def http_get_json(url: str, timeout: float = 10.0) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "commissions-pipeline/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (fixed https URL)
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        # 429 (יותר מדי בקשות) ושגיאות שרת הן זמניות. שאר שגיאות 4xx הן קבועות.
        if e.code == 429 or e.code >= 500:
            raise  # transient: retry
        raise PermanentError(f"HTTP {e.code} from {url}") from e


# exponential backoff: ההמתנה מוכפלת בכל ניסיון.
# jitter: תוספת אקראית, כדי שהרבה לקוחות לא ינסו שוב באותה שנייה.
def with_retries(
    fn: Callable[[], dict], attempts: int = 4, base_delay: float = 1.0, sleep: Callable[[float], None] = time.sleep
) -> dict:
    """Exponential backoff with full jitter: delays ~1s, 2s, 4s (randomised, so many
    clients retrying at once don't hammer the API in lockstep)."""
    for attempt in range(1, attempts + 1):
        try:
            return fn()
        except PermanentError:
            raise
        except Exception:  # noqa: BLE001 - network errors come in many types
            if attempt == attempts:
                raise
            sleep(random.uniform(0, base_delay * 2 ** (attempt - 1)))
    raise AssertionError("unreachable")


# מביא שערים מה-API. בסוף שבוע מתקבלים שערי יום שישי, ולכן published_date נשמר בנפרד.
def fetch_api_rates(
    run_date: date, get_json: Callable[[str], dict] = http_get_json, sleep: Callable[[float], None] = time.sleep
) -> list[tuple]:
    """Rates from the public ECB API. On a weekend the API answers with Friday's rates, so
    `published_date` (what the API says) can be earlier than `rate_date` (what we asked)."""
    url = API_URL.format(day=run_date.isoformat(), base=BASE_CURRENCY, symbols=",".join(QUOTE_CURRENCIES))
    body = with_retries(lambda: get_json(url), sleep=sleep)
    published = date.fromisoformat(body["date"])
    return [
        (published, BASE_CURRENCY, cur, float(rate), "ecb_api", published, url)
        for cur, rate in sorted(body["rates"].items())
        if cur in QUOTE_CURRENCIES
    ]


# קורא את קובצי הספק שעוד לא נטענו ושהמשלוח שלהם הושלם.
def read_vendor_files(landing_dir: str, seen: set[str]) -> list[tuple]:
    rows = []
    root = Path(stream_root(landing_dir, FX_VENDOR))
    for f in sorted(root.glob("date=*/*.json")):
        if str(f) in seen or not (f.parent / SUCCESS_MARKER).exists():
            continue  # already ingested, or the delivery isn't complete yet
        body = json.loads(f.read_text(encoding="utf-8"))
        as_of = date.fromisoformat(body["as_of"])
        for cur, rate in sorted(body["rates"].items()):
            rows.append((as_of, body["base"], cur, float(rate), "treasury_vendor", as_of, str(f)))
    return rows


# מחבר בין שני המקורות, כותב את השורות החדשות ובודק עדכניות.
def run(
    spark: SparkSession,
    landing_dir: str,
    out_dir: str,
    run_date: date,
    max_stale_days: int = 5,
    use_api: bool = True,
    get_json: Callable[[str], dict] = http_get_json,
    sleep: Callable[[float], None] = time.sleep,
) -> dict[str, int]:
    ref = table_ref(out_dir, TABLE)
    existing = read_delta(spark, ref) if table_exists(spark, ref) else None
    seen = {r[0] for r in existing.select("_source_file").distinct().collect()} if existing is not None else set()

    rows = read_vendor_files(landing_dir, seen)
    api_status = "skipped"
    # כשל ב-API לא עוצר את הריצה, כי הוא רק הגיבוי. ב-Free Edition הוא צפוי להיכשל.
    if use_api:
        try:
            api_rows = fetch_api_rates(run_date, get_json, sleep)
            api_rows = [r for r in api_rows if r[6] not in seen]
            rows += api_rows
            api_status = f"ok ({len(api_rows)} new rows)"
        except Exception as e:  # noqa: BLE001 - the API is the secondary provider
            api_status = f"unavailable: {type(e).__name__}: {e}"[:300]
    print(f"ECB API: {api_status}")

    now = datetime.now(UTC)
    if rows:
        df = spark.createDataFrame([(*r, now, RUN_ID) for r in rows], SCHEMA)
        write_delta(df, ref, mode="append", merge_schema=True)

    # שער העדכניות: עדיף משימה אדומה בבוקר מאשר המרה שקטה לפי שער בן שבוע.
    # Staleness gate: the newest rate per currency that is usable for run_date.
    all_rates = read_delta(spark, ref) if table_exists(spark, ref) else None
    if all_rates is None:
        raise RuntimeError("no FX rates at all: neither the vendor file nor the API delivered")
    latest = {
        r["quote_currency"]: r["d"]
        for r in all_rates.filter(F.col("rate_date") <= F.lit(run_date))
        .groupBy("quote_currency")
        .agg(F.max("rate_date").alias("d"))
        .collect()
    }
    stale = {
        c: latest.get(c)
        for c in QUOTE_CURRENCIES
        if latest.get(c) is None or (run_date - latest[c]) > timedelta(days=max_stale_days)
    }
    if stale:
        raise RuntimeError(
            f"FX rates older than {max_stale_days} days for {run_date}: {stale}. "
            "Check the treasury vendor delivery; refusing to convert with stale rates."
        )
    return {"new_rows": len(rows), **{f"age_days_{c}": (run_date - d).days for c, d in latest.items()}}


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--landing-dir", required=True)
    parser.add_argument("--out-dir", required=True, help="Bronze location (path or UC schema)")
    parser.add_argument("--run-date", default="", help="YYYY-MM-DD; empty = today (Israel)")
    parser.add_argument("--max-stale-days", type=int, default=5)
    parser.add_argument("--no-api", action="store_true", help="vendor file only")
    args = parser.parse_args(argv)

    from commissions_pipeline.orchestration.check_sources import resolve_run_date

    spark = get_spark("fx-rates")
    result = run(
        spark,
        args.landing_dir,
        args.out_dir,
        resolve_run_date(args.run_date),
        args.max_stale_days,
        use_api=not args.no_api,
    )
    print(result)


if __name__ == "__main__":
    main()
