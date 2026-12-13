# Fiber Tracker

ISP fiber-optic network topology, splice-box, and equipment port manager. Track clusters, sites, multi-strand cables, fusion splices, device port connections, end-to-end optical/copper trace paths, and planned network expansion scenarios.

> **Doc Version:** 1.3.10
> **Last Updated:** 2026-12-13 12:26 (+02:00)
> **Architecture Hash:** `sha256:f53d585127e97c03`
See [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) for the full architecture map, module boundaries, and extension recipes.

## Built With

- **Framework**: Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4
- **Database**: MySQL + Drizzle ORM (`mysql2`, `drizzle-kit`)
- **Auth & Validation**: `jose` (JWT session cookies), Node `scrypt`, `zod`
- **Testing & Tooling**: Vitest, ESLint, `pnpm`, Docker

## Getting Started

1. Install dependencies:

```bash
pnpm install
```

2. Copy `.env.example` to `.env` and set your MySQL connection string and session secret:

```bash
cp .env.example .env
```

3. Create the database, push the Drizzle schema, and seed the starter topology and admin user (`admin` / `admin123`):

```bash
pnpm db:setup
```

4. Run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in on `/login`.

## Scripts

- `pnpm dev` — start the Next.js development server
- `pnpm build` / `pnpm start` — build and run the production server
- `pnpm test` — run Vitest unit tests (`src/lib/__tests__/`)
- `pnpm lint` — run ESLint
- `pnpm db:setup` — create the MySQL database, push schema, and run `src/db/seed.ts`
- `pnpm db:push` — push Drizzle schema changes to MySQL
- `pnpm db:seed` — run `src/db/seed.ts`
- `npx tsx src/db/migrate-patch.ts` — apply non-destructive schema upgrades to an existing DB
- `pnpm docs:check` — verify `PROJECT_STRUCTURE.md` and `README.md` are up to date with the codebase
