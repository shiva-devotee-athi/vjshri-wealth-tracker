# Master Architecture: 52-Week Micro-Subscription & Loan Tracker

## 1. System Topology & Environment
- **Local Development Environment:** Linux dev container running on **WSL2**, with **Docker Compose** providing local platform infrastructure (`postgres`, `redis`, `mailhog`).
- **CI/CD Pipeline (Deferred / Reserved Slot):** Keep a dedicated `pipelines/` or `azure-pipelines.yml` skeleton reserved for future **Azure Pipelines** integration (lint, TypeScript type-check, unit/integration tests, Drizzle migration dry-checks, and container image builds) once core features stabilize.
- **Application & Data Layers:**
  - **Frontend (`apps/web`):** React + Vite + React Router Framework Mode (v7) + TanStack Query + CSS.
  - **Backend API & GraphQL (`apps/api`):** Node.js 24 + TypeScript + Fastify + Zod + OpenAPI + GraphQL endpoint for analytics & multi-entity ledger fetches.
  - **Persistence & Cache:** PostgreSQL (via Drizzle ORM + SQL migrations) for authoritative financial/ledger state; Redis for refresh-token session state/revocation/rate-limiting/hot analytics cache.
  - **Messaging & Notifications:** **MailHog** in local/dev for capturing outbound emails (welcome, loan disbursement/repayment alerts, late-interest alerts, maturity summary) + **in-app Notification records** in PostgreSQL surfaced on a dedicated **Notifications page**.
  - **File Storage:** Local project filesystem directory (e.g., `storage/uploads/avatars` and `storage/uploads/id-proofs`) mounted via Docker volume when containerized, with metadata stored in PostgreSQL.

---

## 2. Authentication, Sessions & Refresh Token Rotation
- **Access Token (RS256 JWT):**
  - Signed with an RSA private key (`RS256`) and verified with the matching public key (or JWKS).
  - Stored **in memory only** on the frontend (never in `localStorage`).
  - Short-lived (e.g., 10–15 minutes) and carries `sub` (user ID), `role` (`ADMIN` | `SUBSCRIBER`), and token `jti`.
- **Refresh Token Rotation (`HttpOnly` Cookie):**
  - Issued as an opaque or signed token inside a `HttpOnly; SameSite=Lax; Path=/api/auth` cookie (plus `Secure` in HTTPS/production).
  - Tracked in **Redis** (and/or DB session table) by `sessionId` / token family with rotation on every `/api/auth/refresh` call: old refresh token is invalidated immediately and replaced with a new one.
  - **Reuse Detection:** If a previously rotated/revoked refresh token is replayed, revoke the entire token family/session immediately and force re-authentication.
  - **Logout:** Revokes the active session in Redis and clears the refresh cookie.

---

## 3. Domain & Financial State Boundaries
- Enforce all financial rules server-side inside PostgreSQL transactions (`db.transaction(...)`):
  - **52-Week Subscription Cycle:** Fixed **52 weeks** per enrollment across tiers (`₹50`, `₹100`, `₹150`, `₹200`, `₹250`, `₹300`, `₹500`). End-of-cycle payout = `52-week principal + 6%` per your business rules.
  - **Borrowing Cap:** Up to **2× total 52-week subscription** (e.g., `₹10,400` on a `₹100/week` plan).
  - **10-Week Installment Repayment:** Principal `P` repaid over **10 weeks** at `P / 10` per week alongside weekly subscription.
  - **Upfront Interest Deduction:**
    - **Regular Loan:** **8%** deducted upfront from principal (`₹10,000` principal → `₹800` interest deducted → `₹9,200` net disbursed).
    - **Special Offer Loan:** **6%** deducted upfront (`₹10,000` principal → `₹600` interest deducted → `₹9,400` net disbursed), **capped at 2 times per subscriber per 52-week cycle**.
  - **Admin Ledger Columns:** Support `Payer`, `Date`, `week` (`1–52`), `Subscription credit Rs.`, `Installment credit Rs.`, `Installment debit Rs.`, `Special credit Rs.`, `Special debit Rs.`, `Special Interest Rs.`, and `Late Interest Rs.`.

---

## 4. File System Storage Layout (Avatars & ID Proofs)
- Store uploaded files under a controlled directory (e.g., `storage/media/`), mapped by a UUID filename in PostgreSQL (`user_documents` / `users` table):
  - `storage/media/avatars/<userId>/<uuid>.<ext>`
  - `storage/media/id-proofs/<userId>/<uuid>.<ext>`
- Validate MIME type via magic bytes (not just file extension), enforce file size limits, strip/sanitize filenames, and gate **ID proof** reads behind authenticated `ADMIN` (or owner + admin) authorization checks.

---

## 5. Observability, Email & Notifications
- **Log Maintain:** Structured JSON logs (via Fastify/Pino) with correlation/request IDs, user/role context (excluding sensitive tokens/ID numbers), and log rotation/retention rules for local and container runs.
- **Email (`MailHog`):** SMTP client pointed at MailHog (`host: mailhog`, `port: 1025` in Docker network) during dev/test so all emails can be inspected in the MailHog web UI without sending real external mail.
- **In-App Notifications:** Persisted in a `notifications` table (`id`, `recipient_user_id`, `type`, `title`, `body`, `is_read`, `created_at`) and rendered on a dedicated `/notifications` page (plus unread badge/toast alerts).

---

## 6. Implemented Decisions (2026-12-26)
- **MFA:** optional TOTP authenticator, turned on by each user; email and password are enough otherwise. Secrets encrypted with AES-256-GCM, 8 hashed one-time recovery codes.
- **Sessions:** 10-minute RS256 access token; 7-day absolute refresh session in Redis, rotated atomically; reuse revokes the session. Access tokens stop working as soon as the session or ACTIVE status ends.
- **Roles:** `ADMIN` (master access) and `SUBSCRIBER`; the master admin is unique and cannot be changed through subscriber routes.
- **Statuses:** `INVITED`, `ACTIVE`, `SUSPENDED`, `DEACTIVATED`, `DROPPED` (final). Only `ACTIVE` can sign in.
- **Leads:** `NEW` > `CONTACTED` > `CONVERTED` or `REJECTED`. No open self-registration.
- **Tables:** `users`, `subscribers`, `leads`, `mfa_recovery_codes`, `audit_logs`; invites and sessions live in Redis.