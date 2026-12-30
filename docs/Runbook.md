# Runbook: Subscribers API

All commands run from the project root (`subscribers/`) in the WSL2 terminal.

## 1. First-time setup
Needs Docker Desktop (WSL integration on), Node 24 and pnpm.

```bash
pnpm bootstrap --seed   # drop --seed for a clean database
pnpm typecheck && pnpm test
pnpm dev:api
```

`bootstrap` adds missing values to `.env` (never changes existing ones), creates RS256 keys, installs packages, starts Postgres/Redis/MailHog, creates and applies migrations, and creates the master admin. It is safe to repeat.

- API: http://localhost:3000/api/health
- OpenAPI UI: http://localhost:3000/docs (not available in production)
- Mail inbox: http://localhost:8025

## 2. Everyday commands
| Command | What it does |
|---|---|
| `pnpm infra:up` / `pnpm infra:down` | Start / stop services |
| `pnpm dev:api` | API with reload |
| `pnpm db:generate <name>` | New migration `NN-name.sql` after a schema change |
| `pnpm db:migrate` | Apply pending migrations |
| `pnpm admin:create` | Create the master admin from `.env` |
| `pnpm admin:create --reset` | Admin lost password/phone: new password from `.env`, MFA cleared |
| `pnpm db:seed` | Sample data (development only) |
| `pnpm dev:data` | Show users, leads and recent audit entries (development only) |
| `pnpm mfa:code <email>` | Current authenticator code (development only) |
| `pnpm typecheck` / `pnpm test` | Checks (tests need services running) |

## 3. Development seed
All `@dev.local` and `@demo.local` users have password `DevOnly-Password-1`. Run `pnpm db:seed` after migrations; it rebuilds the `@demo.local` ledger, charges and notifications (manual changes to them are lost). Emails appear at http://localhost:8025.

Demo users have 5 finished weeks and are in week 6:

| User | Scenario |
|---|---|
| meena | All on time |
| ravi | Late payment, late interest collected |
| sundar | Part payment |
| kavitha | Regular 8% loan with installments |
| mani | Special 6% loan, missed installment |
| latha | Both special offers used |
| arun | Loan closed early |
| joseph | Special credit and debit |
| farida | Advance payment |
| divya | Corrected entry |
| prakash | Never paid, suspended |

Account status samples (`@dev.local`):

| User | Status |
|---|---|
| asha, bala | ACTIVE |
| chitra | INVITED |
| deepu | SUSPENDED |
| elsa | DEACTIVATED |
| faisal | DROPPED |

Leads: gopi (NEW), hema (CONTACTED), irfan (REJECTED). Seed, `dev:data` and `mfa:code` refuse to run on a non-local database or with `NODE_ENV=production`.

## 4. First admin sign-in
Email and password are `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. Sign in at http://localhost:5173/login.

**MFA is optional.** To turn it on, open **Security**, enter your password, add the setup key to an authenticator app and enter the code. Save the 8 recovery codes; they are shown once. Turn it off on the same page. If the phone and codes are lost, use `pnpm admin:create --reset` (admin) or reset-access (subscriber).

## 5. Workflows
**Lead to subscriber**
1. Visitor: `POST /api/public/leads` (name, email, phone). Admin gets an email.
2. Admin: `GET /api/leads?status=NEW`, contact them, then `PATCH /api/leads/:id` with `CONTACTED` or `REJECTED`.
3. Admin: `POST /api/leads/:id/convert` with `weeklyPlanAmount` and `cycleStartDate`.
4. User: takes the token from the invite email, `POST /api/auth/activate` (password of 12+ characters), then signs in.

**Status changes:** `PATCH /api/subscribers/:id/status` with `status` and `reason`.

| From | Allowed to |
|---|---|
| INVITED | DEACTIVATED, DROPPED (ACTIVE only by activating) |
| ACTIVE | SUSPENDED, DEACTIVATED, DROPPED |
| SUSPENDED | ACTIVE, DEACTIVATED, DROPPED |
| DEACTIVATED | ACTIVE (if previously activated), DROPPED |
| DROPPED | none (final) |

Any non-active status ends the user's sessions immediately.

**Subscriber lost password or phone, or invite expired:** `POST /api/subscribers/:id/reset-access`.

## 6. Migrations
1. Edit `api-framework/src/db/schema/index.ts`.
2. `pnpm db:generate ledger-entries` creates `02-ledger-entries.sql`.
3. Read the SQL, then `pnpm db:migrate`.
4. Commit the `.sql` file and `drizzle/meta/` together.

Never edit or rename an applied migration; add a new one. There are no automatic down-migrations, so back up before migrating real data:
`docker compose exec -T postgres pg_dump -U app subscribers > backup.sql`

## 7. Rate limits
| Route | Limit |
|---|---|
| All routes (per IP) | 100/min |
| Public lead form | 3/hour |
| login, activate | 5/min |
| mfa/verify | 10/min |
| refresh, logout | 20/min |

5 wrong passwords (per email and IP) or 5 wrong MFA codes (per account) lock for 15 minutes.

## 8. Troubleshooting
| Symptom | Fix |
|---|---|
| `ECONNREFUSED` 5432/6379 | `pnpm infra:up` |
| Env validation error | `pnpm bootstrap` adds missing values |
| `ACCOUNT_LOCKED` | Wait 15 minutes |
| Invite token invalid after restarting containers | Sessions and invites live in Redis; use reset-access |
| `inviteEmailSent: false` | Check MailHog is running, then reset-access |
| `BAD_ORIGIN` | Set `WEB_ORIGIN` to the web app's exact address |

## 9. Before going live (not done yet)
- Set `NODE_ENV=production`, HTTPS, real SMTP with authentication/TLS, strong database and Redis passwords.
- Enable Redis persistence and scheduled database backups.
- Set Fastify `trustProxy` to match your reverse proxy, or rate limits will see the proxy's IP.
- Back up `MFA_ENC_KEY` securely; losing it forces every user to redo MFA.
- Build a production start script; only the development one exists.
