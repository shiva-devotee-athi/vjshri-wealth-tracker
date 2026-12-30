# Master API Guidance: Fastify, Zod, OpenAPI, Drizzle & GraphQL

## 1. Transport & Protocol Split
- **REST (`Fastify` + `Zod` + `OpenAPI`):**
  - Use for mutations, workflows, authentication, file uploads/downloads, and operational endpoints where OpenAPI schemas are published:
    - `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`
    - `GET /api/subscribers`, `POST /api/subscribers`, `GET /api/subscribers/:id`
    - `POST /api/ledger/entries` (record weekly subscription, loan debit, installment credit, special credit/debit, special/late interest)
    - `POST /api/loans` (calculate & disburse regular 8% or special 6% loan, enforcing 2× subscription cap and max 2 special offers per 52-week cycle)
    - `POST /api/uploads/avatar`, `POST /api/uploads/id-proof`, `GET /api/files/:docId`
    - `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`
    - `GET /api/health`
- **GraphQL (`/graphql`):**
  - Use for **Dashboard analytics** and **complex nested fetches** (e.g., admin multi-subscriber weekly ledger matrix across weeks `1–52`, overdue/late-interest summaries, special-offer usage counts `0–2`, and subscriber maturity projections).
  - Enforce authentication and role-based authorization inside GraphQL resolvers/context just like REST routes.

---

## 2. Validation, Error Handling & OpenAPI
- **Zod First:** Define request params, query strings, JSON bodies, and response shapes as Zod schemas (`zod`) and infer TypeScript types directly (`z.infer<typeof ...>`).
- **OpenAPI Generation:** Register Fastify OpenAPI/Swagger plugins and map Zod schemas to JSON Schema so `/docs` (or `/openapi.json`) stays accurate for published REST endpoints.
- **`PlatformError` Standard:**
  - Normalize all domain, validation, auth, conflict, and storage errors into a shared `PlatformError` class/shape (`code`, `message`, `statusCode`, `details`, `requestId`).
  - Never leak raw SQL errors, stack traces, or internal paths in production responses.

---

## 3. Drizzle ORM, PostgreSQL & Transactions
- **Schema & Migrations:** Keep Drizzle schema definitions in `src/db/schema/` and generate versioned SQL migrations via Drizzle Kit (`drizzle-kit generate` / `migrate`). Never mutate schema ad-hoc without a migration file.
- **Money & Precision:** Store monetary amounts in **paise (integer)** or exact decimal/numeric types (`numeric(12, 2)` / `bigint` minor units) to avoid floating-point rounding drift (`0.1 + 0.2` issues).
- **Atomic Ledger & Loan Writes:**
  - Wrap loan creation + upfront interest calculation + initial ledger debit entry in a single DB transaction.
  - Wrap weekly subscription / installment / late-interest / special credit/debit entries in transactions and increment `rev` deterministically when revising/amending entries.
  - Trigger in-app notification creation and MailHog email dispatch after commit (or via a background/outbox worker so failed email delivery does not roll back valid ledger entries).

---

## 4. Redis Usage Rules
- **Auth Sessions & Rotation:** Store active refresh token IDs, token family versions, and revoked token blacklists with TTLs matching token expiry.
- **Rate Limiting & Locks:** Use Redis for login/refresh rate limiting and optional short-lived distributed locks when disbursing loans or running batch late-interest checks.
- **Analytics Caching:** Cache expensive GraphQL dashboard aggregates with short TTLs and invalidate/bust keys on ledger or loan mutations.

---

## 5. Implemented: Auth, Leads & Users (2026-12-26)
- **Ledger:** `GET|POST /api/ledger/entries`, `PATCH /api/ledger/entries/:id`, `POST /api/ledger/late-check`, `GET /api/ledger/summary`, `GET /api/ledger/me`.
- **Notifications:** `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`. Saved in-app, then emailed.
- **Auth:** `POST /api/auth/activate`, `/login` (returns tokens, or an MFA ticket if the user turned MFA on), `/mfa/verify`, `/mfa/setup`, `/mfa/enable`, `/mfa/disable`, `/refresh`, `/logout`; `GET /api/auth/me`.
- **Public:** `POST /api/public/leads` (3/hour per IP, honeypot field `website`).
- **Admin leads:** `GET /api/leads`, `PATCH /api/leads/:id`, `POST /api/leads/:id/convert`.
- **Admin subscribers:** `GET|POST /api/subscribers`, `GET /api/subscribers/:id`, `PATCH /api/subscribers/:id/status`, `POST /api/subscribers/:id/reset-access`.
- **Health:** `GET /api/health`.
- **Permissions:** `src/lib/permissions.ts`; every protected route uses `requirePermission`.
- **Migrations:** `pnpm db:generate <name>` produces `NN-name.sql` (Drizzle Kit plus rename).
- Rate limits and status rules: see `Runbook.md`.