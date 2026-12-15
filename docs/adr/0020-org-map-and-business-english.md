# 0020. The organisation map is data, not lessons, and business English is a first-class course area

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
Adir wants to understand how a company around a data team works: who the roles are, what each one does, how a request travels
from an idea to a dashboard, which meetings and documents exist, and how to speak about it in English. He asked for an
interactive hierarchy chart with department filters, invented characters with a name and a role, and himself as the CEO for the
experience. Everything has to stay on free tiers, work on a phone first, and be accessible.

## Options considered
1. **Put the org world only inside lessons.** Simple, but a chart, filters and a role card need structured data, and lessons
   would repeat the same facts. Rejected.
2. **Draw the chart as one image or one hand-made SVG.** Pretty, but not searchable, not keyboard navigable, not translatable
   to a text alternative, and heavy on phones. Rejected.
3. **Structured YAML for people, roles, meetings, documents and English drills, checked by CI, rendered by the site.** Chosen.

For portraits: generate images with a paid or credit-based tool for everyone (rejected, the zero-cost rule), or generate only a
few for seniors and use initials avatars for the rest. Chosen: the five most senior people got a generated portrait before the
free quota ended; everyone else gets an initials avatar coloured by division.

## Decision
- Data lives in `course/org/` (divisions, journey, roles, meetings, documents, people), `course/templates/` and `course/english/`.
  A new `org` check in `tools.course_ci` enforces the rules (one root, no cycles, exactly one learner who is the CEO, every role
  has a person, portrait files exist, minimum sizes for the level check, pronunciation list, false friends and scenarios).
- The build adds the areas `org`, `templates` and `english`. The site reads them through the generic content client.
- The chart is an ARIA tree with roving focus, RTL-aware arrow keys, and three views of the same data (chart, list, table), so the
  text alternative is the list and the table. The person card opens in a side panel on desktop and in a sheet on phones.
- Portraits are 160 px webp (about 3 KB), loaded lazily.
- Business English is a module (m44) plus a page with a level check saved in the browser, a pronunciation list that uses the
  browser speech engine, false friends, and role-play scenarios. The role-play prompt is built on the client and can be copied
  into any chat. It is not wired to a tutor server, because that would need a paid API key.
- Modules m40 to m44 use orders 120 to 124, after the SQL (100 to 105) and Python (110 to 115) academies, so the path map hides
  them and the org pages link to them.

## Consequences
- Adding a role or a person is a YAML change and CI keeps the tree consistent.
- Only five portraits exist. More can be added by dropping a webp file into `site/public/org/portraits/` and setting `portrait:`.
- The "this is you" mark is shown for any signed-in learner on the CEO card, because there is one learner by design.
- A new sidebar area changes the visual baselines; the `update-visual` label regenerates them.
