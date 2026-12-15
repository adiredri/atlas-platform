---
paths:
  - "src/commissions_pipeline/governance/**/*.py"
  - "docs/adr/0010-*.md"
---
- Adding a PII column means adding `pii:` to its data contract. A test fails if a PII column is not masked.
- Analysts are granted the serving schema only. Never grant them the physical schemas.
- Run `python -m pytest tests/unit/test_governance.py -q` after every change here.
