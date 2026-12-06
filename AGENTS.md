# DentalMedic agent instructions

Self-hosted, multi-tenant dental practice management: Next.js 16 App Router, React 19, strict TypeScript, Tailwind 4/shadcn UI, Prisma 7 and MySQL. Clinics are `Hospital` records; tenant isolation uses `hospitalId`. Better Auth handles web sessions; mobile and patient authentication also use jose JWTs.

## Dev environment

- Use Node 24 (`.nvmrc`) and npm 11; `package.json` permits `^22.22.2 || >=24.15.0`.
- Install locked dependencies with `npm ci` (as CI does); `package-lock.json` is the npm lockfile.
- `postinstall` generates the Prisma client; Husky installs through `prepare`.
- Local setup, from the repository root:

```sh
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d
npm run db:migrate:deploy
npm run db:seed
npm run dev
```

- Before migrations/startup, configure `DATABASE_URL`, `NEXTAUTH_SECRET`, `ENCRYPTION_KEY` (64 hex characters) and `CRON_SECRET`; `.env.example` documents generation. Auth still uses the `NEXTAUTH_*` names despite using Better Auth.
- Dev Compose runs backing services only: MySQL 3306, Redis 6379, MinIO 9000/9001, Mailpit 1025/8025. The app runs natively on http://localhost:3000.
- Redis is optional; set `REDIS_URL` and run `npm run worker` for the BullMQ worker. AI providers are optional too.
- Seeding creates demo users/data: use a disposable development/test database, never production. Dev Compose has public, weak credentials.

## Build & test

Exact npm scripts from `package.json`:

| Command                 | Purpose                                       |
| ----------------------- | --------------------------------------------- |
| `npm run dev`           | Next development server                       |
| `npm run build`         | Production build                              |
| `npm run start`         | Serve an existing production build            |
| `npm run lint`          | ESLint across the repo                        |
| `npm run typecheck`     | Whole-project `tsc --noEmit -p tsconfig.json` |
| `npm run format:check`  | Read-only Prettier check                      |
| `npm run format`        | Rewrite formatting across the whole repo      |
| `npm run test`          | Vitest, once                                  |
| `npm run test:watch`    | Vitest watch mode                             |
| `npm run test:coverage` | Vitest with V8 coverage                       |
| `npm run test:e2e`      | Playwright end-to-end suite                   |
| `npm run test:all`      | Vitest followed by Playwright                 |
| `npm run db:generate`   | Regenerate Prisma client                      |

- CI runs type checking, lint, format checking, Vitest with coverage, and a production build; E2E is a separate workflow. CI uses Node 24.
- Vitest discovers `tests/**/*.{test,spec}.{js,ts,tsx}`, excluding `tests/e2e/**`; environment is jsdom. Put tests under `tests/`, not the stale `__tests__/` paths in CONTRIBUTING.md.
- `tests/setup.ts` supplies test env values, global fetch/router/header mocks and English next-intl mocks. API tests mock `@/lib/prisma` and auth helpers; they do not require a live database.
- Type checking excludes tests; passing `npm run typecheck` does not check test-file types.
- Playwright requires a migrated, seeded disposable MySQL database and installed browsers. CI installs Chromium with `npx playwright install --with-deps chromium`.
- Playwright starts/reuses the dev server locally; with `CI` set, build first because it starts `npm run start`. Base URL is fixed at localhost:3000. Local runs select six browser/device projects; CI selects Chromium only.
- E2E specs use `test` from `tests/e2e/fixtures/auth.ts`: its per-test client IP prevents sign-in rate-limit exhaustion. Keep fixture accounts aligned with `prisma/seed.ts`.

## Layout & conventions

- `app/(auth)/`: staff authentication; `app/(dashboard)/`: staff modules; `app/portal/`: patient portal; `app/pay/`: public payment links; `app/api/**/route.ts`: HTTP handlers.
- **Authentication is local**: address + password, no e-mail. There is no reset link, no verification link and no invitation; the clinic administrator sets a password from Settings → Staff and the person changes it at their next sign-in. Better Auth has no `sendResetPassword`, so `/request-password-reset` is refused. Outgoing e-mail (notifications only) is switched off per installation with `EMAIL_ENABLED=false` — see `lib/email-enabled.ts`.
- `components/ui/` contains shadcn primitives; feature components and hooks live in `components/` and `hooks/`. Files are generally kebab-case; exported React components are PascalCase.
- `lib/services/` handles communications; `lib/queue/` background jobs; `lib/payment-gateways/`, `lib/tax/`, `lib/storage/` and `lib/ai/` hold integrations.
- `@/*` resolves from the repository root, not a `src/` directory. Prettier uses two spaces, single quotes, no semicolons, ES5 trailing commas and a 100-character width.
- Staff API handlers call `requireAuthAndRole(allowedRoles?)` from `lib/api-helpers.ts`, return its error response on failure, and scope clinic queries to the authenticated `hospitalId`.
- **Every route needs both halves**: a session (or the public route's own guard) _and_ a clinic filter. The filter goes in the `where` clause, or the record is read and its `hospitalId` checked in code before it is touched. A route that touches a table with `hospitalId` without either is a tenant leak. The public endpoints carry their own guards: the shared limiter from `lib/rate-limit.ts` (the sign-up is capped at thirty an hour per client address), the signed `state` of the OAuth callbacks, the payment webhook's signature.
- **OAuth callbacks** take their `state` from `lib/oauth-state.ts`: it is signed with the server secret and carries an expiry. Never build it from plain JSON — an unsigned state can be forged to store one user's tokens against another user's calendar.
- Import the shared, audit-enabled `prisma` from `@/lib/prisma`; it wraps Prisma with `withAuditLog` and shares one connection pool per process.
- API responses use `NextResponse.json`; user-facing errors use `await translateError(...)` from `lib/i18n/api-messages`. Server failures use `logger.error({ err: error }, 'message')` from `lib/logger`; that logger is server-only.
- UI text uses next-intl catalogues in `messages/`; API translations live in `messages/api/`. Supported locales are `en-IN`, `en-US`, `de-DE`, `pt-BR`; locale comes from user/clinic context, not locale URL segments. Use `useClinicFormatters()` and `lib/i18n/` for clinic-aware dates/currency; see `docs/LOCALIZATION.md`.
- CONTRIBUTING.md specifies Conventional Commits (`feat(scope): ...`, `fix(scope): ...`). The pre-commit hook typechecks staged TS changes, lints staged code and formats staged files; pre-push blocks direct pushes to `main`/`develop` and runs Vitest.

## Database & pitfalls

- Schema: `prisma/schema.prisma`; CLI configuration: `prisma.config.ts`; app connection: `lib/prisma.ts` through the MariaDB adapter. Prisma CLI loads `.env` explicitly in its config.
- For schema changes use `npm run db:migrate -- --name short_description_of_change` and include the migration under `prisma/migrations/`. Keep `migration_lock.toml` tracked.
- Do not substitute `npm run db:push` for migrations in submitted changes: it leaves no migration history and can break subsequent `migrate deploy` runs.
- `lib/generated/prisma/` is ignored output, not hand-maintained source. Server types/client come from `@/lib/generated/prisma/client`; client-safe enum imports come from `@/lib/generated/prisma/enums`.
- `prisma migrate dev` no longer regenerates the Prisma 7 client by itself; the `db:migrate` script explicitly generates it. Regenerate after schema changes or when imports from `lib/generated/` are missing.
- Never invoke `tsc` with individual file arguments: that ignores tsconfig and breaks the `@/*` alias. Use the project-wide typecheck script.
- If MySQL already occupies 3306, change the dev Compose host port and `DATABASE_URL` together. MinIO's one-shot `createbuckets` container exiting with status 0 is expected.
- Do not hand-edit `.next/`, `next-env.d.ts`, coverage or Playwright output. `npm run format` rewrites the whole tree; use `format:check` for verification without unrelated churn.
- Prefer `docs/DEVELOPMENT.md` and actual config/source over older CONTRIBUTING.md architecture notes: auth is Better Auth, not NextAuth v5, and tests live in `tests/`.
