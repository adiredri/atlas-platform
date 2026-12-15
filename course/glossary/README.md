# Glossary and library content (WS-D)

One YAML file per entry in `terms/<id>.yaml`. An entry is a term, tool, language, format or role.
Extended entries (the "library" pages) add `long: library/<id>.md`, a Markdown file with six fixed
Hebrew sections: מה זה, מתי משתמשים, דוגמה, חלופות, עלות ומורכבות, איפה זה בפרויקט.
`domains.yaml` lists the 18 domains and maps each to a lifecycle colour (`stage`).

## Fields

| Field | Meaning |
|---|---|
| `id` | kebab-case, ASCII. It is the URL slug (`/term/<id>`), so no underscores. |
| `en`, `he` | English term and the natural Hebrew translation. Where Hebrew speakers use the English term (Lakehouse), `he` says so. |
| `kind` | `term`, `tool`, `language`, `format` or `role`. |
| `domains` | One or more ids from `domains.yaml`. The first one sets the card colour. |
| `tier` | 1 core (every Data Engineer should know it), 2 common, 3 advanced or niche. |
| `icon` | A Simple Icons slug that exists in `simple-icons@16.39.0`, or `null` (the UI draws a monogram). |
| `aliases` | Spellings that search must match: Hebrew spellings, abbreviations, and the `snake_case` form of the id. |
| `short` | One or two sentences in Hebrew. |
| `long` | Path to the extended entry, relative to `course/`, or `null`. |
| `lessons` | Lessons that introduce the term. Do not edit by hand: run `python -m tools.course_ci link-lessons` (CI warns when a list is stale). |
| `see` | Ids of related entries. Every id must exist. |
| `in_project` | True when `adiredri/insurance-agent-commissions` uses it. |
| `used_by_site` | True when the course site itself runs on it (Supabase, Vercel, JWT and so on). |
| `status` | `ready` or `stub`. Lesson authors may add a `stub` (`he`, `en`, `short`, `domains`), and WS-D completes it. |
| `verified` | Date the facts in the entry were last checked. |

## Rules for new entries

- Pattern in running text: Hebrew explanation, English term, Hebrew translation, for example "תזמור (orchestration)".
- Do not state a version, price or default unless it was checked by web search. Record the date in `verified`.
- A claim about the repo must name a real path. Paths in extended entries were checked against `main` (2026-12-15).
- Code samples that are not from the repo start with `# illustrative example`. Samples from the repo name the file and say `(shortened)` when cut.
- Icons: some brands are not in Simple Icons any more or never were (dbt, Tableau, Amazon S3, Amazon Redshift, SQL Server, Oracle, Apache Iceberg, Hudi, Beam, Dagster, DataHub, Redpanda, Confluent are absent from 16.39.0). They get `icon: null`.

## Batch 1 (tier-1 pass), 2026-12-15

317 entries: 199 terms, 90 tools, 11 formats, 10 roles, 7 languages. 40 of them are extended entries.
The first 63 come from the spec `#library` demo and keep its wording. The rest were added by domain.
Entries marked `used_by_site` were added at the request of the plan v2 change (accounts and hosting).

## Batch 2 (WS-D), 2026-12-15

819 entries (365 before): 412 new from this batch (nine of them folded into the AI track's entries when both landed, so 777 counting only this batch plus main, then the AI track's additions), 48 lesson-thread stubs completed, 61 extended entries (21 new, each checked against real paths in the repo).
New domains: `business` (org, strategy, finance), `product-management` (agile, documents, meetings) and `ai-architecture` (LLM applications, Claude, agents).
Other threads (org and business, AI track) add their own stubs under the same format. If a stub has the same id as an entry here, keep this one and merge the aliases.

The library UI is `site/src/features/library/` (routes `/library` and `/term/:id`, plus palette search). Tool logos come from
`icons.data.json`, generated from the `icon:` slugs by `npm run gen:icons` in `site/`; a test fails when it is out of date.
The sort "popularity" is `tier`, then entries the repo uses, then entries with an extended entry or lessons (`popularityRank` in `model.ts`).

## Popularity and tier: sources and limits

Tiers are an editorial judgement from public signals, not a computed rank. What was actually consulted:

- Stack Overflow Developer Survey 2025: PostgreSQL is the most used database among professional developers (reported by secondary write-ups; the primary survey page was not fetched).
- DB-Engines ranking (September 2026 snapshot via a secondary copy): Oracle, MySQL, SQL Server and PostgreSQL are the top four. Databricks was seventh in July 2026.
- Job-post frequency and official documentation: judged by the author, not measured. A systematic count is a follow-up.

## Facts checked by web search on 2026-12-15

- Kafka 4.0 (March 2025) removed ZooKeeper and runs in KRaft mode only: kafka.apache.org release announcement.
- Airflow 3.0 was released in April 2025.
- Fivetran and dbt Labs completed their merger on 2026-06-01. In May 2026 Fivetran announced it would steward Great Expectations (GX Core stays Apache 2.0).
- Databricks recommends Liquid Clustering for all new tables. It replaces partitioning and Z-ORDER and cannot be combined with them.
- Terraform moved from MPL to BSL in August 2023, and OpenTofu is the Linux Foundation fork.
- Azure Synapse has no announced retirement, but Microsoft steers customers to Fabric.
- Fabric is billed by capacity units plus OneLake storage. No prices are quoted in entries.
- Databricks pipelines naming: "Lakeflow Spark Declarative Pipelines" (earlier "Lakeflow Declarative Pipelines", earlier Delta Live Tables).

- Qlik completed its acquisition of Talend on 2023-05-16 (Qlik press release and trade press).
- Azure Active Directory was renamed Microsoft Entra ID (announced 2023-07-11, Microsoft Learn).
- Databricks Workflows is now called Lakeflow Jobs (Databricks blog, 2025).
- Entries added in batch 2 otherwise state no version, price or limit, so they need no dated source.

## Known gaps

- A term only gets `lessons` once a lesson lists it in `terms`; many batch 2 entries have none yet.
- Extended entries that mention ADR 0015 (DuckDB) point to a decision WS-C has not merged yet.
- Popularity is editorial. A measured count (job posts, GitHub stars) is a follow-up.
- The library has no entry preview sheet: a card opens the entry page, and lessons show a small definition card (Prose.tsx).
