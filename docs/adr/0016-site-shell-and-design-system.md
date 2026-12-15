# 0016. Site shell: React SPA with path routes, a token-driven design system, hosted on Vercel

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The Data Atlas course site (`site/`) is a Hebrew-first, right-to-left learning site that many workstreams build
on in parallel: content areas, engines, accounts. It first targeted a claude.ai artifact (hash routes only,
no network beyond the artifact's own files). Plan v2 moved it to a public Vercel deployment with Supabase for accounts,
so hash routing and the artifact sandbox constraints no longer apply. The shell must still let teams add
features without editing shared files, enforce the design spec (`#design`) mechanically, and stay accessible on a phone.

## Options considered
1. **Next.js.** Server rendering is not needed (the site is static content plus client logic), adds a server runtime and
   more moving parts for parallel teams.
2. **Vite + React SPA, hash routes.** Works anywhere, but ugly URLs, no per-page previews to share, and conflicts with plain `#anchor` links.
3. **Vite + React SPA, path routes with a Vercel rewrite.** Clean URLs (`/lesson/m05-l3`), static hosting, previews per PR. Needs a rewrite and a strict header policy.

## Decision
Option 3. Vite 8, React 19, TypeScript strict, Tailwind CSS v4, Radix primitives for behaviour (focus, keyboard, dismiss),
React Router for paths, and `vercel.json` for the SPA rewrite and a strict Content-Security-Policy (own origin, Supabase over https and wss,
Google Fonts, `cdn.jsdelivr.net/pyodide/`, no inline scripts or styles).

Supporting decisions:
- **Tokens as the single source.** All colours, sizes, radii and durations live in `src/ui/tokens.css` (colours with `light-dark()`, so
  `data-theme`, the system setting and a nested preview frame all work). `scripts/check-tokens.mjs` fails the build on a hard-coded
  colour or size elsewhere.
- **Logical direction only.** A local ESLint rule (`atlas/logical-only`) bans `ml-`, `pl-`, `left-`, `text-left` and the like; CSS is checked too.
- **Features register themselves.** Each `src/features/<area>/manifest.ts` exports routes, search providers and optional shell slots
  (`accountMenu`, `notifications`). The shell finds them with `import.meta.glob`; duplicate routes or slots fail at start-up and in tests.
- **The UI library is router-agnostic.** Components render links through `<AppLink>`; the app injects React Router's `Link`.
- **Device class by context.** `DeviceProvider` decides phone or desktop (1024px) once; buttons, dialogs/sheets and the shell read it, so the `/ui`
  gallery can preview the other layout inside a frame.
- **Latin runs are isolated** (`<bdi>`) by `IsoNode` in UI text, with the same regular expression the Markdown build step will use.
- **Verification.** Playwright runs against `vite preview`, which serves the same headers as Vercel, so a CSP violation fails the test.
  Visual baselines use fonts served from devDependencies, so one set is valid on every machine.

## Consequences
- Easier: adding a feature is one folder; design drift and RTL mistakes are caught by CI; deep links work.
- Harder: the CSP forbids inline styles and scripts, so third-party snippets need a hash or a file. Engines that need `eval` must be justified (WASM is allowed via `wasm-unsafe-eval`).
- The CSP allows `https://*.supabase.co` until the Supabase project URL exists; tighten it to the exact host then.
- Revisit when server-side rendering or per-page SEO becomes a requirement.
