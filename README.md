# VJshri Wealth & Membership

A full-stack tracker for a 52-week membership plan with loans: a **portfolio project**, not a financial service. All sample data is fictional.

## What it does
- Joining requests, invite-only accounts, optional TOTP MFA, rotating refresh tokens.
- Weekly ledger, payment proof with admin verification, late interest, in-app and email notifications.
- Money requests with a fund-sufficiency check before approval.

## Stack
TypeScript, Fastify, Zod, Drizzle, PostgreSQL, Redis, React 19, React Router 7, TanStack Query, Docker, GitHub Actions.

## CI/CD
| Stage | What runs | File |
|---|---|---|
| CI (pull requests and branches) | Migration drift check, type check, tests against real Postgres and Redis, seed smoke test, web build, dependency audit | `.github/workflows/ci.yml` |
| Release (`main` and version tags) | CI, then API and web images pushed to GitHub Container Registry | `.github/workflows/release.yml` |

Deployment to a server is intentionally out of scope.

## Run locally
Needs Docker, Node 24 and pnpm.

```bash
pnpm bootstrap --seed
pnpm dev
```

See [Runbook](docs/Runbook.md), [application flow](docs/application_flow.md), [architecture](docs/master_architecture.md) and [design system](docs/design_system.md).

## How it was built
Built with Claude as an AI pair programmer. I set the requirements and business rules and reviewed the direction; see `docs/` for the decisions.

## Known limitations
- Test coverage is thin: sign-in and access control, plus CSS rules. Money calculations have no tests yet.
- Behind the sample nginx proxy, rate limits see the proxy's address until `trustProxy` is configured.
- The API image runs TypeScript through `tsx`; there is no compiled production build.
