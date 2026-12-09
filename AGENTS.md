<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- project-docs:regen -->
## Project documentation

- **Before starting any task**, read `PROJECT_STRUCTURE.md` for the architecture, then run `pnpm docs:check` to see whether it is current.
- **If the check reports STALE**, or your change adds, removes or renames modules, dependencies, scripts, entry points or architectural boundaries, regenerate the docs **before you finish the task** by following the `project-structure-docs` skill at `C:\Users\AmerH\.gemini\config\skills\project-structure-docs\SKILL.md`.
- Regeneration means: re-investigate the changed areas, update `PROJECT_STRUCTURE.md`, the facts in `README.md`, and any affected documentation in `docs/` (if present), then run `python scripts/project_docs.py stamp --bump minor` (or `--bump patch` / `--bump major`) and confirm `pnpm docs:check` exits `0`. Never edit the Doc Version / Last Updated / Architecture Hash lines by hand.
- Watched paths (changing these makes the docs stale): `src`, `package.json`, `drizzle.config.ts`, `next.config.ts`, `tsconfig.json`, `Dockerfile`.
<!-- /project-docs:regen -->
