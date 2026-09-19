# MCycle

Menstrual cycle tracking web app with:
- Account registration and login
- **Passkey (WebAuthn) login** — sign in with fingerprint, face, or device PIN, plus password login
- **Multi-person cycle tracking support**
- Persistent PostgreSQL storage
- Monthly calendar view
- Editable cycle defaults
- Configurable menstruation, follicular, ovulation, and luteal phase windows
- Prediction highlights for next ovulation (orange) and next menstruation (red)

## Tech Stack

- Next.js (App Router) + React + TypeScript
- Tailwind CSS 4
- Prisma ORM + PostgreSQL
- Zod (request validation), bcryptjs (password hashing), date-fns (date math)
- @simplewebauthn/server + @simplewebauthn/browser (passkeys)
- Vitest (unit/API tests) + Playwright (e2e smoke tests)

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Copy environment variables:

```bash
cp .env.example .env
```

3. Update `DATABASE_URL` in `.env` to your PostgreSQL instance.

4. Run Prisma migration and generate client:

```bash
npm run prisma:migrate
npm run prisma:generate
```

5. Start the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

6. Run unit and API tests:

```bash
npm test
```

7. Install Playwright browser (first time only):

```bash
npx playwright install chromium
```

8. Run end-to-end smoke tests (Playwright starts the dev server itself; a PostgreSQL database reachable via `DATABASE_URL` must be running):

```bash
npm run test:e2e
```

## Environment Variables

- `DATABASE_URL`: Postgres connection string
- `WEBAUTHN_ORIGIN`: the exact origin the app is served from (used to verify passkey ceremonies; defaults to `http://localhost:3000`)
- `WEBAUTHN_RP_ID`: the relying-party domain for passkeys; defaults to the hostname of `WEBAUTHN_ORIGIN`

When deploying, set `WEBAUTHN_ORIGIN` to the public URL (e.g. `https://your-app.up.railway.app`) and `WEBAUTHN_RP_ID` to its hostname. Passkeys are bound to that domain — changing it invalidates previously registered passkeys.

## Main App Routes

- `/`: landing page with app preview and auth links
- `/register`: account creation
- `/login`: account login (password or passkey)
- `/app` and `/app/dashboard`: redirect to the current month's calendar
- `/app/calendar` and `/app/calendar/[year]/[month]`: monthly calendar and predictions (the index redirects to the current month)
- `/app/cycle-defaults`: edit cycle defaults per person
- `/app/cycles/[id]`: edit phase windows for a cycle
- `/app/settings`: manage tracked people and passkeys, export account data, delete account

Route protection for everything under `/app` lives in [`src/proxy.ts`](src/proxy.ts), which redirects unauthenticated visitors to `/login`.

## Passkey (WebAuthn) Authentication

- **Registration**: while logged in, add a passkey from **Settings → Passkeys**. The browser creates a discoverable credential scoped to `WEBAUTHN_RP_ID`.
- **Login**: "Login with passkey" on `/login` runs a ceremony with no `allowCredentials` list, so the authenticator offers the saved credential — no email needed.
- **Challenge handling**: each ceremony's challenge is issued via a short-lived, `httpOnly` cookie scoped to `/api/auth/passkey`, and is single-use. This keeps verification stateless across server restarts and instances.
- **Verification**: responses are verified server-side with [`@simplewebauthn/server`](https://simplewebauthn.dev) against `WEBAUTHN_ORIGIN` and `WEBAUTHN_RP_ID`; credential public keys and sign counters are stored in the `PasskeyCredential` table and counters are updated on every login.
- Registration and removal of passkeys are audit-logged (`PASSKEY_REGISTERED` / `PASSKEY_REMOVED`), and passkey logins are logged as `LOGIN` with `method: "passkey"`.

## Cycle Calculation

The pure cycle-math module lives in [`src/lib/cycle/calculateCycle.ts`](src/lib/cycle/calculateCycle.ts) and is covered by unit tests in [`calculateCycle.test.ts`](src/lib/cycle/calculateCycle.test.ts).

- Input: a menstruation start date plus `CycleDefaults` (`cycleLengthDays`, `menstruationDays`, `ovulationDays`, `lutealDays`).
- Validation: `cycleLengthDays` must be in the range **15–60**; otherwise `calculateCyclePrediction` throws `"Cycle length is out of supported range"`.
- Phase derivation (relative to the cycle start):
  - Menstruation: day `0` → day `menstruationDays - 1`
  - Ovulation start offset: `cycleLengthDays - lutealDays - ovulationDays`
  - Ovulation window: `ovulationDays` long starting at that offset
  - Luteal window: `lutealDays` long, ending on day `cycleLengthDays - 1`
  - Follicular window: fills the gap between menstruation end and ovulation start
- Phase types (in order): `MENSTRUATION`, `FOLLICULAR`, `OVULATION`, `LUTEAL`
- Returns `nextOvulation` (start of the ovulation window) and `nextMenstruation` (start + `cycleLengthDays`).

Run the cycle unit tests:

```bash
npx vitest run src/lib/cycle/calculateCycle.test.ts
```

## API Highlights

All endpoints return a consistent JSON envelope: `{ ok: true, data }` on success and `{ ok: false, error }` on failure.

- `GET/POST /api/people`: manage multiple person profiles (DELETE at `/api/people/:id`)
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/auth/passkey/register/options` and `POST /api/auth/passkey/register/verify`: register a passkey (requires login)
- `POST /api/auth/passkey/login/options` and `POST /api/auth/passkey/login/verify`: sign in with a discoverable passkey (no email required)
- `GET /api/auth/passkey`: list registered passkeys
- `DELETE /api/auth/passkey/:id`: remove a passkey
- `GET/PATCH /api/cycle-defaults`
- `GET/POST /api/cycles`
- `GET/PATCH/DELETE /api/cycles/:id`
- `PATCH/DELETE /api/cycles/:id/phases/:phaseId`
- `POST /api/user/export`
- `POST /api/user/delete`

## Deployment on Railway

This repo is packaged for Railway with [railway.toml](railway.toml).

### 1. Create Railway services

1. Create a new Railway project.
2. Add a PostgreSQL service.
3. Add a web service from this GitHub repo.
4. Link the web service to the PostgreSQL service.

### 2. Configure variables in the web service

Set these environment variables:

- `DATABASE_URL`: use Railway Postgres connection string (injected automatically when linked, or paste manually)

### 3. Build and start behavior

Railway uses these commands from `railway.toml`:

- Build: `npm ci && npm run build:railway`
- Start: `npm run start:railway`

`start:railway` runs Prisma migrations before boot:

- `prisma migrate deploy`
- `next start -p ${PORT:-3000}`

### 4. Deploy

Push to your connected branch. Railway will build, run migrations, and start the app.

If you need to run migration deploy manually in a Railway shell:

```bash
npm run prisma:migrate:deploy
```

## Deployment on Coolify

This repo is packaged for Coolify with `nixpacks.toml`.

### 1. Create services

1. Create a PostgreSQL service in Coolify.
2. Create an application service from this GitHub repo.
3. Use the Nixpacks build pack.
4. Attach the PostgreSQL database to the application.

### 2. Configure variables in the application

Set these environment variables:

- `DATABASE_URL`: use the PostgreSQL connection string from your Coolify database service

### 3. Build and start behavior

Coolify will pick up these commands from `nixpacks.toml`:

- Build: `npm run build:railway`
- Start: `npm run start:railway`

`build:railway` runs Prisma client generation during build:

- `prisma generate`
- `next build`

`start:railway` runs Prisma migrations before boot:

- `prisma migrate deploy`
- `next start -p ${PORT:-3000}`

### 4. Deploy

Deploy the application from Coolify. The build will install dependencies, generate the Prisma client, apply migrations on startup, and start the Next.js server.

## Notes

- This app is for tracking support and prediction. It is not medical advice.
