# site: אטלס הדאטה (Data Atlas)

Hebrew-first (right-to-left) learning site for this repo. Vite 8 + React 19 + TypeScript + Tailwind CSS v4 + Radix, hosted on Vercel.
Architecture and the reasons behind it: [ADR 0016](../docs/adr/0016-site-shell-and-design-system.md). Design spec: the `#design` section of the course spec.

```bash
cd site
npm ci
npm run dev          # http://localhost:5173
npm run lint         # ESLint (incl. logical-only direction rule) + token check
npm run typecheck
npm test             # Vitest
npm run build
npm run test:e2e     # Playwright against `vite preview` (serves the production headers); build first
npm run test:e2e:update   # local baselines, for a quick look only (see the note below)
```

## Adding a feature

Create `src/features/<area>/manifest.ts` and default-export a `FeatureManifest`:

```ts
import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';

const manifest: FeatureManifest = {
  id: 'library',
  routes: [{ path: '/library', area: 'library', title: 'מילון וספרייה', component: lazy(() => import('./LibraryPage')) }],
  search: [{ id: 'terms', group: 'מונחים', search: (q) => [/* { id, title, subtitle, to: '/term/x' } */] }],
};
export default manifest;
```

No central routes file is edited. Pages get `params` for paths like `/lesson/:id`. Two features claiming the same path (or the same shell slot) fail at start-up.
Shell slots (`slots: { accountMenu, notifications }`) are reserved for the accounts workstream.

## Rules (CI enforces them)

- Colours, sizes, radii and durations come from `src/ui/tokens.css`. No hex, `rgb()` or `px` elsewhere.
- Logical direction only: `ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`. Never `ml-`, `pr-`, `left-`, `text-left`.
- Hebrew text with Latin words goes through `<IsoNode>` / `<Iso>` / `useIso()`; code and file names use `<Ltr>`.
- Every internal link is `<AppLink to="/path">`; never a bare `<a href>` for internal navigation.
- Every component has its states in the `/ui` gallery, and the gallery is covered by visual and axe tests at 360/768/1280, light and dark.

## Visual baselines

Screenshots differ slightly between machines (font hinting, text shaping), so the baselines that count are
the ones made on the GitHub runner. After an intended visual change: add the label `update-visual` to the
pull request. The `site` workflow then regenerates `tests/__screenshots__`, commits them to the branch, and
you remove the label and push once more (a commit made with the workflow token does not start new checks).

## Where it runs

Production: https://data-atlas-six.vercel.app (Vercel project `data-atlas` in team MyBiz, root directory `site`, public).
The Vercel build runs `npm run build`, whose `prebuild` step makes the course content and the engine assets.

## Deploys

Vercel deploys are metered, so the site is not built on every push. `vercel.json` runs `scripts/vercel-ignore.sh`
(ignore build step): a build starts only for a commit on `main` whose message contains the deploy tag
(the word deploy in square brackets, for example at the end of the squash-merge title). Previews of other branches
and pull requests are skipped. A redeploy started from the Vercel dashboard or the Vercel MCP is not a git push and
is not affected.
