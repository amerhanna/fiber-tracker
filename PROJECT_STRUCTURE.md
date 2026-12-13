# Fiber Tracker Project Structure

Fiber Tracker is a full-stack ISP fiber-optic network, splice-box, and equipment port management application built with Next.js (App Router), React, TypeScript, Tailwind CSS, and Drizzle ORM backed by MySQL. It models clusters, sites, multi-strand cables, fusion splices, equipment ports, and end-to-end optical/copper trace paths behind cookie-based operator authentication.

> **Doc Version:** 1.4.2
> **Last Updated:** 2026-12-13 22:15 (+02:00)
> **Architecture Hash:** `sha256:c174baf677bd5d26`
## Documentation Versioning

This document carries a content-based fingerprint so staleness can be verified without relying on commit hashes.

- **Doc Version** — semantic version of this document, bumped on every regeneration.
- **Last Updated** — local date, time and UTC offset of the last regeneration.
- **Architecture Hash** — `sha256:<16 hex>` over the sorted paths and contents of all tracked, non-ignored files in: `src`, `package.json`, `drizzle.config.ts`, `next.config.ts`, `tsconfig.json`, `Dockerfile`.
- **Staleness check** — run `pnpm docs:check`; it exits `0` when the docs match the code and `1` when they are stale.

## Tech Stack & Commands

| Concern | Choice |
| --- | --- |
| Language / runtime | TypeScript (`^5`), Node.js (Docker image `node:22-slim`) |
| Framework | Next.js `16.5.0` (App Router, Turbopack), React `19.3.1`, Tailwind CSS `4.3.3` |
| Database / ORM | MySQL (`mysql2`), Drizzle ORM (`0.45.4`), `drizzle-kit` |
| Auth & validation | `jose` (HS256 JWT in `httpOnly` cookie), Node `crypto.scryptSync`, `zod` |
| Package manager | `pnpm@12.23.0` |
| Install / dev / build | `pnpm install` / `pnpm dev` / `pnpm build` / `pnpm start` |
| Database setup / seed | `pnpm db:setup`, `pnpm db:push`, `pnpm db:seed`, `npx tsx src/db/migrate-patch.ts` |
| Lint / test / docs | `pnpm lint` / `pnpm test` (Vitest) / `pnpm docs:check` |
| Deploy | Multi-stage [Dockerfile](Dockerfile) (`next start` on port `3000`) |

## Directory Overview

- [**`src/`**](src): Application source code, organized into Next.js routes, UI components, database layer, and domain logic.
  - [**`src/app/`**](src/app): Next.js App Router entry points, global styles ([globals.css](src/app/globals.css)), [login/](src/app/login/page.tsx), authenticated [**`(dashboard)/`**](src/app/(dashboard)) pages, and REST [**`api/`**](src/app/api) route handlers.
  - [**`src/components/`**](src/components): Client UI components (`*Client.tsx` page controllers), shared shell ([AppShell.tsx](src/components/AppShell.tsx) with Network/Management navigation groups, global cluster & scenario selectors, and planning banner), expansion planner ([ScenariosClient.tsx](src/components/ScenariosClient.tsx)), topology visualizations ([SiteDiagram.tsx](src/components/SiteDiagram.tsx), [TraceModal.tsx](src/components/TraceModal.tsx)), and primitives ([ModalDialog.tsx](src/components/ModalDialog.tsx), [FiberBadge.tsx](src/components/FiberBadge.tsx), [PortIcon.tsx](src/components/PortIcon.tsx), [PortBuilder.tsx](src/components/PortBuilder.tsx), [WirelessConfigFields.tsx](src/components/WirelessConfigFields.tsx), [SaveDeviceTypeModal.tsx](src/components/SaveDeviceTypeModal.tsx)).
  - [**`src/db/`**](src/db): MySQL pool & Drizzle instance ([index.ts](src/db/index.ts)), relational schema ([schema.ts](src/db/schema.ts)), database creation ([setup.ts](src/db/setup.ts)), starter seed ([seed.ts](src/db/seed.ts)), default device templates ([default-templates.ts](src/db/default-templates.ts)), and non-destructive upgrade & test-cluster seed script ([migrate-patch.ts](src/db/migrate-patch.ts)).
  - [**`src/lib/`**](src/lib): Pure domain rules & graph tracer ([topology-rules.ts](src/lib/topology-rules.ts)), pure expansion scenario projection & conflict rules ([scenario-rules.ts](src/lib/scenario-rules.ts)), user permission rules ([user-rules.ts](src/lib/user-rules.ts)), standardized site/cable naming helpers ([naming.ts](src/lib/naming.ts)), DB loaders & cascading deletes ([topology-db.ts](src/lib/topology-db.ts), [scenario-db.ts](src/lib/scenario-db.ts)), active cluster & scenario cookie/query helpers ([active-cluster.ts](src/lib/active-cluster.ts), [active-scenario.ts](src/lib/active-scenario.ts)), auth helpers ([auth.ts](src/lib/auth.ts)), API response helpers ([api-helpers.ts](src/lib/api-helpers.ts)), TIA-598 color/label helpers ([colors.ts](src/lib/colors.ts)), and unit tests ([`__tests__/`](src/lib/__tests__/topology-rules.test.ts)).
- [**`public/`**](public): Static SVG assets served from `/`.
- [**`scripts/`**](scripts): Tooling scripts, including [project_docs.py](scripts/project_docs.py) for documentation hashing and staleness checks.
- **Root files**: [package.json](package.json), [drizzle.config.ts](drizzle.config.ts), [next.config.ts](next.config.ts), [eslint.config.mjs](eslint.config.mjs), [tsconfig.json](tsconfig.json), [Dockerfile](Dockerfile), [.env.example](.env.example), [.project-docs.json](.project-docs.json), [AGENTS.md](AGENTS.md).
- **Generated / gitignored paths**: `.next/` (Next.js build output), `node_modules/` (dependencies), `.env` (local `DATABASE_URL` and `AUTH_SECRET`), `tsconfig.tsbuildinfo`, `next-env.d.ts`.

## Core Concepts

### Data Model & Topology Rules
The relational schema in [schema.ts](src/db/schema.ts) models a hierarchical ISP physical network:
- **Clusters & Sites**: Every `site` belongs to one `cluster` (`onDelete: restrict`), has a name unique within its cluster (`sites_cluster_name_idx`), and stores optional `mapX`/`mapY` coordinates for the cluster topology view.
- **Cables & Strands**: `cables` have categories (`fiber`, `fiber_patch`, `pigtail`, `ethernet`, `other`). Inter-site cables connect `siteAId` and `siteBId` within the **same cluster** (`validateCableSameCluster`). Intra-site cables (`pigtail`, `fiber_patch`, or `siteBId === null || siteBId === siteAId`) terminate both ends inside a single site. Only `fiber` and `pigtail` cables have rows in `cable_strands`.
- **Splice Boxes & Splices**: `splice_boxes` live at a site and hold `splices` linking two `cable_strands`. Splicing a `pigtail` strand to a non-pigtail fiber automatically syncs the pigtail strand's `label` and `colorHex` in `POST /api/splices` ([splices/route.ts](src/app/api/splices/route.ts)).
- **Equipment, Ports & Templates**: `equipment` at a site contains ordered `equipment_ports` (with `addressable` devices supporting optional `ipAddress`, `subnetMask`, `gateway`, and `macAddress` fields, and `wireless_radio` devices additionally storing `antennaPower`, `wirelessMode`, `ssid`, `encryption`, `frequency`, `channelWidth`, and `countryCode` — intentionally omitting passwords/credentials). Reusable presets live in `equipment_templates` (seeded by [default-templates.ts](src/db/default-templates.ts), including Ubiquiti PowerBeam/NanoStation and MikroTik LHG/SXTsq radios) with an `addressable` flag.
- **Wireless Links**: `wireless_links` connects `apEquipmentId` to `stationEquipmentId` across `wireless_radio` devices within the same cluster, supporting both Point-to-Point (1-to-1) and Point-to-Multipoint (1 AP to multiple Stations) via `/api/wireless-links` ([wireless-links/route.ts](src/app/api/wireless-links/route.ts)).
- **Connections**: Links a site's `portAId` to a `kind` target: `strand` (`strandId`), `cable` (`cableId`), `port` (`portBId` on equipment in the same site), or `external` (`externalText`).
- **Expansion Scenarios (Current vs. Planned)**: `scenarios` and `scenario_changes` store delta operations (`add_*` and `remove_*`, attributed via `createdByUserId`) on top of the live database. Planned additions use negative virtual IDs (`-change.id`) while live entities use positive IDs (`> 0`). Pure functions in [scenario-rules.ts](src/lib/scenario-rules.ts) project `Live + Additions - Removals` into `TopologyGraph`, compute BOM diffs, and validate conflicts; [scenario-db.ts](src/lib/scenario-db.ts) provides scenario cloning and atomic `effectuateScenario()` execution (applying removals and additions to Live and deleting the scenario). Active workspace mode is resolved via the `ft_scenario` cookie or `?scenario=` query parameter ([active-scenario.ts](src/lib/active-scenario.ts)).

### Graph Tracing & Validation Boundary
All topology invariants and path-tracing algorithms live as pure TypeScript functions in [topology-rules.ts](src/lib/topology-rules.ts) with zero database imports, while Drizzle queries and aggregations live in [topology-db.ts](src/lib/topology-db.ts):
- **Termination capacity**: Inter-site strands/cables allow at most 1 termination per site; intra-site strands/cables allow up to 2 within their site. Ethernet cables cannot be spliced (`validateSplicePlacement`), and each port accepts one connection (`validateConnectionPlacement`).
- **End-to-end tracing**: `traceFromStart` (returning `TraceHop[]` with `isInterSite` metadata, `wireless_link` PtP bridges, `wireless_ap` PtMP summaries, and stopped `splitter` summary hops for `/api/trace` and [TraceModal.tsx](src/components/TraceModal.tsx)) walks ports, connections, strands, splices, `media_converter` single-sibling bridges, `wireless_radio` PtP/PtMP links, and stops at `splitter` devices while resolving each splitter port's furthest traced endpoint, flagging mismatched fiber colors across splices. `buildAllStrandPaths` computes all connected strand chains for `/strands` and `GET /api/strands/paths`.

### Authentication & Request Lifecycle
- **Sessions**: [auth.ts](src/lib/auth.ts) hashes passwords with `scryptSync` + per-user random salt and signs 7-day HS256 JWTs (`jose`) into the `httpOnly` cookie `ft_session` using `AUTH_SECRET`.
- **Dashboard pages**: [DashboardLayout](src/app/(dashboard)/layout.tsx) verifies `getSession()` and the live user record on the server (`force-dynamic`), redirecting unauthenticated or deleted visitors to `/login`. Pages pass initial props to `*Client.tsx` components inside [AppShell.tsx](src/components/AppShell.tsx).
- **Self-service & admin user rules**: Pure rules in [user-rules.ts](src/lib/user-rules.ts) enforce that only the `admin` user (`requireAdminSession`) can create users, edit accounts, reset passwords, or delete users via `/users` and `/api/users/**`. Any signed-in user can update their own display name and password (verified against their current password) on `/account` ([AccountClient.tsx](src/components/AccountClient.tsx)) via `/api/account`.
- **API routes**: Handlers under `src/app/api/**` (except `auth/login`, `auth/logout`) call `requireApiSession()`, `requireCurrentUser()`, or `requireAdminSession()`, validate JSON inputs with `zod`, check domain invariants via [topology-rules.ts](src/lib/topology-rules.ts) and [user-rules.ts](src/lib/user-rules.ts), and map errors via `handleRouteError` in [api-helpers.ts](src/lib/api-helpers.ts) (`400` validation, `403` admin-only, `409` duplicate/FK or domain conflict, `500` unexpected).

## Conventions & Boundaries

- **Pure domain rules vs. DB layer**: Keep validation, graph traversal, naming defaults, and scenario projection pure in [topology-rules.ts](src/lib/topology-rules.ts), [scenario-rules.ts](src/lib/scenario-rules.ts), [user-rules.ts](src/lib/user-rules.ts), and [naming.ts](src/lib/naming.ts) so Vitest tests ([topology-rules.test.ts](src/lib/__tests__/topology-rules.test.ts), [scenario-rules.test.ts](src/lib/__tests__/scenario-rules.test.ts), [user-rules.test.ts](src/lib/__tests__/user-rules.test.ts), [naming.test.ts](src/lib/__tests__/naming.test.ts)) run without MySQL; keep SQL/Drizzle queries in [topology-db.ts](src/lib/topology-db.ts), [scenario-db.ts](src/lib/scenario-db.ts), and route handlers.
- **Path alias & linting**: Import project modules via `@/*` (`./src/*` in [tsconfig.json](tsconfig.json)). ESLint uses `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript` ([eslint.config.mjs](eslint.config.mjs)).
- **Dynamic rendering**: All authenticated `(dashboard)` pages export `export const dynamic = "force-dynamic"` so cookie auth and live MySQL data are never statically cached.
- **Cable naming**: `(site_a_id, name)` is unique in MySQL so intra-site cable names (`pigtail`, `fiber_patch`, and intra-site `ethernet`/`other`/`fiber`) can repeat across sites; `POST /api/cables` additionally enforces per-cluster uniqueness for inter-site cables. Standardized UI defaults live in [naming.ts](src/lib/naming.ts) (`f<low>-<high>`, `e<low>-<high>`, `c<low>-<high>`, `pg-N`, `fp-N`, `ep-N`).
- **Schema changes**: Update [schema.ts](src/db/schema.ts) and push with `pnpm db:push`, or add idempotent `ALTER`/`CREATE` steps to [migrate-patch.ts](src/db/migrate-patch.ts) for existing deployments.

## Extending the Project

### Adding a New API Resource & Dashboard View
1. **Schema**: Add tables or enums in [schema.ts](src/db/schema.ts) (and non-destructive migration logic in [migrate-patch.ts](src/db/migrate-patch.ts) if upgrading existing DBs), then run `pnpm db:push`.
2. **Domain & DB loaders**: Add pure validation/helpers in [topology-rules.ts](src/lib/topology-rules.ts) (with tests in [topology-rules.test.ts](src/lib/__tests__/topology-rules.test.ts)) and Drizzle queries in [topology-db.ts](src/lib/topology-db.ts).
3. **API route**: Create `src/app/api/<resource>/route.ts` (and `[id]/route.ts`), guarding handlers with `requireApiSession()`, validating with `zod`, and returning errors via `handleRouteError`.
4. **UI**: Add a `force-dynamic` server page under `src/app/(dashboard)/<route>/page.tsx`, a client component in `src/components/`, and register the link in `NETWORK_NAV_ITEMS` or `MANAGEMENT_NAV_ITEMS` inside [AppShell.tsx](src/components/AppShell.tsx).

### Adding a New Topology Rule or Trace Hop
1. Implement and export the rule or hop logic in [topology-rules.ts](src/lib/topology-rules.ts).
2. Add unit tests covering valid, invalid, and edge cases in [topology-rules.test.ts](src/lib/__tests__/topology-rules.test.ts) and verify with `pnpm test`.
3. Wire the rule into the corresponding `POST`/`PATCH` route handler and/or update [TraceModal.tsx](src/components/TraceModal.tsx) if a new `TraceHop` kind is introduced.

## Maintaining These Docs

Regenerate with the `project-structure-docs` skill (`C:\Users\AmerH\.gemini\config\skills\project-structure-docs\SKILL.md`) when architecture changes, update [README.md](README.md) alongside this file, and verify with `pnpm docs:check`.

---
*This document is intended for AI agents and new contributors to quickly understand the architecture.*
