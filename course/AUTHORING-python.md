# Authoring the Python academy and arena (WS-I)

Read `course/AUTHORING.md` first (lesson anatomy, front matter, Hebrew style, term rule). This file adds what is
specific to Python: the curriculum, how a Python problem works, and the commands.

```
python -m venv .venv && . .venv/bin/activate        # Python 3.11
pip install -r requirements-course.txt -r requirements-course-python.txt   # the second file pins pandas, the CI runs solutions with it
python -m tools.course_ci validate                  # a red validate is a red PR
python -m tools.course_ci.fill_expected course/problems/python/py-001.yaml   # computes `expected`
```

## 1. Curriculum: modules m30 to m35 (path order 110 to 115)

The academy page `/python` lists them. They are hidden from the path map (order >= 100), like the SQL academy.
`module.yaml`: `stage: processing` (`ingestion` for m32), `coverage: part`, `roles` like SQL's.

| Module | Title (he) | Lessons |
|---|---|---|
| m30 order 110 | בסיס השפה | 1 משתנים וטיפוסים, 2 טקסט ו-f-string, 3 רשימות, tuple ו-set, 4 מילונים, 5 תנאים ולולאות, 6 comprehensions, 7 פונקציות, 8 שגיאות וחריגים, 9 מיון ו-lambda, 10 סיור בקוד Python של הפרויקט |
| m31 order 111 | Python מעבר לבסיס | 1 iterators ו-generators, 2 מחלקות ו-dataclass, 3 מודולים וייבוא, 4 context manager ו-with, 5 decorators, 6 type hints, 7 collections ו-itertools, 8 תאריכים ו-Decimal |
| m32 order 112 | קבצים, פורמטים ו-API | 1 pathlib, 2 csv, 3 json, 4 YAML ותצורה, 5 regex, 6 קריאות HTTP ו-API, 7 logging, 8 משתני סביבה וסודות |
| m33 order 113 | pandas | 1 Series ו-DataFrame, 2 בחירה וסינון, 3 groupby, 4 merge, 5 תאריכים, 6 ניקוי: null וכפילויות, 7 חלונות: rank, shift, cumsum, 8 apply מול vectorized, 9 pandas מול SQL |
| m34 order 114 | PySpark לצד pandas | 1 SparkSession ו-DataFrame, 2 lazy evaluation, 3 חלונות ב-Spark, 4 join ו-broadcast, 5 UDF מול פונקציות מובנות, 6 לקרוא את קוד ה-Spark של הפרויקט |
| m35 order 115 | הנדסת תוכנה בפייתון | 1 pytest ו-fixtures, 2 pydantic, 3 חבילות ו-pyproject, 4 mypy ו-typing, 5 לוגים ותצפיתיות, 6 מבנה פרויקט, 7 idempotency ו-retry, 8 נקודות כניסה ו-CLI |

Total about 49 lessons. Lesson ids `m30-l1`.. . A lesson `exercise` is `{kind: python, run: py-NNN}` when a
problem fits, otherwise `{kind: repo, run: "python -m pytest ... -q"}` (always for PySpark, which does not run in
the browser: show the pandas equivalent next to it, and give a repo exercise with a ready test).

Widgets: `widget: py-play` (runnable editor) or `widget: py-pandas` (same, pandas loaded). The starter code is the
**first Python code block of section 5 (שחק עם זה)**. Keep it short, runnable, and printing something. Lessons
about PySpark have no widget (Spark does not run in the browser); use a static comparison table instead.

Every lesson anchors in real repo code through `code_refs` (the repo has about 5,000 lines of Python in
`src/commissions_pipeline`). A language lesson uses a real function as its running example, not a toy.

## 2. Terms

New terms go in `course/glossary/terms/<id>.yaml` with `status: stub` (`he`, `en`, `short`, `domains`; see
`course/glossary/README.md`), kebab-case ASCII. Already in the glossary: `python`, `pandas`, `numpy`, `pydantic`,
`pytest`, `dataframe`, `json`, `csv`, `yaml`, `regex`, `retry`, `idempotency`, `rest-api`, `api`, `serialization`,
`lazy-evaluation`, `apache-spark`, `window-function`, `broadcast-join`, `python-wheel`, `ruff`, `null`, `data-type`,
`string-function`, `date-function`, `timezone`, `deduplication`, `group-by`, `join`, `merge`, `command-line`.
Check `ls course/glossary/terms` before adding one; WS-D completes the stubs.

## 3. A Python problem (`course/problems/python/py-NNN.yaml`, `lang: python`)

Fields are the same as SQL problems (see `course/schema/problem.schema.json`) plus two Python fields.

| Field | Meaning |
|---|---|
| `python_prelude` | Code run first, in the same namespace. Defines the input data and imports. The page shows it to the learner under "הנתונים", so the prompt need not repeat it. |
| `starter` | What is in the editor. A comment or a function signature, never the answer. |
| `python_epilogue` | Optional. Run after the learner's code. For function problems: it calls what the learner defined on fixed inputs and sets `result`. The page shows it too. |
| `solution` | A complete answer. CI runs `prelude + solution + epilogue` and compares `result` with `expected`. |
| `expected` | Computed by `python -m tools.course_ci.fill_expected` from the solution. Never hand-written. |
| `compare` | `{mode: ordered}` when order matters, else the default (unordered). Use `tolerance` for floats. |
| `diagnostics` | Known wrong answers with a Hebrew hint, as in SQL. A diagnostic must never match the correct result (CI checks). |

The learner's answer must end in a variable named `result`. How `result` becomes a table (one rule for the browser
and for CI, `site/src/engines/workers/result_table.py`):

| `result` is | Table |
|---|---|
| a pandas DataFrame | its columns and rows, index dropped (`reset_index()` to keep it) |
| a pandas Series | index column plus one value column named like the series |
| list of dicts | columns = keys in order of first appearance |
| list of lists or tuples | columns = `expected.columns` (put them in `columns_hint` while drafting) |
| list, tuple or set of scalars | one column (a set is sorted) |
| a dict | one row, the keys are the columns |
| a number, string, bool, None | one row, one column |

Rules of thumb:
- Make `expected` small and decisive: 3 to 12 rows. Plant one edge case per problem (a None, a duplicate, a
  tie, an empty list), the way the SQL problems do.
- The checker compares with tolerance 1e-6 (floats), so `round()` only when the prompt says so.
- No randomness, no wall-clock time, no network, no files. Pyodide runs Python 3.14 and CI runs 3.11: use only
  syntax and behaviour that is the same in both.
- Allowed libraries: the standard library, `pandas`, `numpy`. PySpark is never run in a problem; use `spark_note`
  for the Spark version of the answer.
- 3 hints, from gentle to strong. Hint 3 may show the shape of the answer, not the answer.
- `explanation` says why the solution is right and names the trap. `interviewer_checks` says what an interviewer
  looks for. `topics` are glossary term ids. `lessons` link the lesson(s) that teach it.
- Hebrew in `title_he`, `prompt`, `hints`, `explanation`, and in code comments inside `starter`.

Id ranges: py-001..py-040 (WS-I, language and basics), py-041..py-080, py-081..py-120 (content threads). Target mix
per 40: about 15 easy, 17 medium, 8 hard; about a third marked `interview: true`.
