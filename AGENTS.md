# Agents

This project uses the Payload CMS skill at `.agents/skills/payload/`.
Start with `.agents/skills/payload/SKILL.md` for a quick reference, then see `.agents/skills/payload/reference/` for detailed docs.

## Feature Validation & E2E Video Recording

- A new user-facing feature is **not considered done** until:
  1. A Playwright E2E test covers the feature's main user flow.
  2. The E2E test passes with video recording enabled (e.g. `sops exec-env secrets.enc.json 'pnpm test:e2e:flows'` or `sops exec-env secrets.enc.json 'pnpm test:e2e -- <spec>'`).
  3. The final response explicitly points to the recorded `.webm` video file path(s) under `test-results/videos/` so the user can visually validate the flow.
- `test-results/` is gitignored — **never** commit video recordings or Playwright test artifacts to git.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
