# 0017. Lesson renderer, path map and Phase A content

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The course site needs one component that renders every lesson from the compiled content
(ADR 0016 shell, `tools/course_ci` build), a map that shows the 19 modules and where the learner
stands, and the first modules of content (foundations, landscape, modeling, incremental
processing, data quality). Learners range from complete beginners to people preparing for a
Head of Data interview.

## Decisions
- **One renderer, ten fixed parts.** `site/src/features/lesson/` renders the ten sections from
  the content build. Section HTML is already sanitized by the build and is injected as is;
  interactivity (quiz, bug hunt, architect question, widget, tutor, term cards) is mounted around it.
- **Content is fetched in chunks.** `ContentStore` reads the manifest once and then only the chunk
  holding the requested id, cached by hash.
- **Beginner mode is a stored preference, not a different lesson.** It opens the "simpler" layer
  and shows `prereq_terms` before the lesson, so authors write one lesson.
- **Progress is local first.** `localStorage` (`atlas.lessons.v1`) plus a `window` event
  `atlas:progress`; the account layer (WS-M) syncs from that event. The tutor token comes through
  `setTutorTokenProvider()`, so the renderer does not import the auth store.
- **Next and previous follow lifecycle order**, the order the term validator guarantees
  ("no term before it is explained"). The role track (BI first, engineer, ...) changes the path
  map and the recommended next lesson, not the lesson footer.
- **The path map shows planned modules too** (marked "soon"), so the whole curriculum is visible
  from day one. Modules with `order >= 100` (the SQL academy) have their own page and are hidden.
- **Widgets are a registry by id** (`widget:` in front matter), loaded lazily. Three exist:
  `scd2-time-machine`, `watermark-replay`, `dq-tolerance`; each mirrors a rule that is tested in the
  repo's Python tests, so the lesson and the code cannot drift silently.

## Content conventions learned while writing Phase A
- Every lesson starts from a real incident or question in the repo and links code through
  `code_refs`; `ref:` names must match exactly one `code_refs` symbol (duplicates such as `run`
  or `transform` in several files are ambiguous, link only one).
- Exercise kind `repo` is a pytest command on an existing test file; SQL and Python exercises
  wait for the arena.
- Front matter values containing `: ` must be quoted, and `null` in a list must be `"null"`.

## Consequences
- A new lesson needs only Markdown and a quiz file; no code change.
- The renderer depends on the exact shape of the content build; the Playwright suite uses a
  committed fixture (`site/tests/fixtures/content`) that must be regenerated when that shape changes.
- Progress is per browser until the account layer syncs it.
