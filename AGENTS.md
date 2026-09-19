<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# MCycle

Menstrual cycle tracking web app. Next.js (App Router) + TypeScript + Prisma/PostgreSQL + Tailwind CSS 4. Multi-person tracking: every cycle belongs to a `ManagedPerson` owned by an authenticated `User`.

## Commands

- `npm run lint` — ESLint (must pass with zero errors/warnings)
- `npm test` — Vitest unit/API tests (`src/**/*.test.ts`)
- `npm run test:e2e` — Playwright smoke tests (auto-starts the dev server, but needs a PostgreSQL database reachable via `DATABASE_URL`)
- `npx tsc --noEmit` — typecheck (no dedicated script)
- `npx prisma generate` — regenerate client after schema changes (requires `DATABASE_URL` set, a dummy value works)

## Conventions

- **Ownership scoping (security-critical):** every Prisma query on person-scoped data (`ManagedPerson`, `CycleInstance`, `Phase`, `CycleDefaults`) must include `managedPerson: { userId }` (or `where: { id, userId }` for people) so users can never read or mutate another user's data. Never look up by bare `managedPersonId`/`id` in authenticated routes.
- **API envelope:** all API routes return `{ ok: true, data }` via `ok()` and `{ ok: false, error }` via `fail()` from `src/lib/api.ts`. Validate request bodies with Zod and read fields from `parsed.data`, never from the raw body.
- **Audit logging:** mutations write an `auditLog` entry using the `AuditAction` enum from `@prisma/client` (not string literals).
- **Cycle math:** the single source of truth for phase-window derivation is `src/lib/cycle/calculateCycle.ts`. Do not re-implement offset math elsewhere; client components use `calculatePhaseWindowsISO` and shared view types from `src/lib/cycle/view.ts`.
- **Default cycle constants:** use `DEFAULT_CYCLE_DEFAULTS` from `calculateCycle.ts` instead of hardcoding 28/5/1/14.
- **Auth:** session cookie managed in `src/lib/auth/session.ts`; route protection via `src/proxy.ts` (this Next.js version's replacement for `middleware.ts`) plus a server-side check in `src/app/app/layout.tsx`.
- **WebAuthn/passkeys:** ceremony wrappers live in `src/lib/auth/webauthn.ts` (@simplewebauthn/server v13); do not call the library directly from routes. Registration/login challenges are single-use, short-lived cookies handled in `src/lib/auth/passkey-challenge.ts` — never store them in module state. RP ID/origin come from `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN` in `src/lib/auth/constants.ts`; changing them invalidates existing passkeys.
- **Client state:** the selected managed person is provided by `src/app/app/ManagedPersonProvider.tsx` (`useManagedPerson`); do not reintroduce a competing context.
- Prisma schema changes require a migration in `prisma/migrations/` (deployed automatically on start via `start:railway`).
