# Changelog

Add an entry for every feature, rule or plan change, and update the related guide in `docs/`.

## 2026-12-26: Official logo, public landing page, filter fix
- `public/logo.svg` is the logo and favicon.
- Home page has how-it-works, features, plans, FAQ, SEO tags, `robots.txt` and is pre-rendered.
- Return figures stay hidden until `REGISTRATION` in `components/landing.tsx` is filled (unregistered deposit schemes may not be advertised).
- Filter menus close on outside click or Escape.

## 2026-12-26: Money requests and fund analysis
- Request > verified > prepared > sent > received, with repayment deadline; ledger loan entry created on sent.
- Admin sees cash in hand, commitments and a Safe / Tight / Short verdict before approving.
- Modals and drawers close on outside click.
- Run `pnpm db:generate money-requests && pnpm db:migrate`.

## 2026-12-26: Password rules and payment verification
- New passwords: 8+ characters with upper, lower, number, special character, no spaces. Show/hide eye on password fields.
- Subscribers report payments with proof or a cash note; admins acknowledge before the ledger changes. No payment gateway.
- Run `pnpm db:generate payment-submissions && pnpm db:migrate`.
- Flows: `application_flow.md`. Next: money request flow (designed, not built).

## 2026-12-26: New background colour and loading screens
- Page background `#F5F7F6` with green-tinted greys; white text on green.
- Branded splash screen and skeleton placeholders replace plain "Loading" text.

## 2026-12-26: VJshri WEALTH & MEMBERSHIP rebrand and tables
- Application name and logo (`components/logo.tsx`, `public/favicon.svg`).
- `Rev` removed; run `pnpm db:generate remove-entry-rev && pnpm db:migrate`. Corrections are tracked in the audit log.
- Shared table: column sort, checkbox filters, 20 rows per page, row click opens a right drawer with all columns.
- Sidebar menu and redesigned notifications page.

## 2026-12-26: Scenario seed
- `pnpm db:seed` also creates `@demo.local` users with 5 weeks of collections, loans, late charges and notifications (see Runbook).

## 2026-12-26: MFA is now optional
- Email and password sign in. Users may turn the authenticator on or off on `/security` (password needed).
- New API: `POST /api/auth/mfa/setup`, `/mfa/enable`, `/mfa/disable`. Login returns tokens, or a ticket when MFA is on.
- Replaces the earlier "mandatory MFA" decision.

## 2026-12-26: Ledger, money flow and subscriber dashboard
- Table `ledger_entries` (amounts in paise). Run `pnpm db:generate ledger && pnpm db:migrate`.
- API: `GET|POST /api/ledger/entries`, `PATCH /api/ledger/entries/:id`, old row kept in audit log, `GET /api/ledger/summary?year=`, `GET /api/ledger/me`.
- UI: ledger filters (year, cycle week, name, phone), weekly and yearly charts, subscriber payment history.
- Working assumptions to confirm: slots 1-9 are unlabelled check marks; late interest is typed in by the admin; charts use calendar weeks; a week is "paid" when subscription credit reaches the weekly plan.
- Still to build: loan calculator and limits, late-interest rules, maturity payout, notifications, uploads, MFA QR code, ledger tests, deployment.

## 2026-12-26: Web UI and design system
- Public, sign-in, activation, admin and subscriber screens connected to the API.
- Emerald and cream tokens in `tokens.css`, no-px CSS rule with `csstest`, `design_system.md`.

## 2026-12-26: API authentication, leads and user management
**Added**
- Password + authenticator-app (TOTP) MFA with one-time recovery codes.
- RS256 access tokens (10 min), rotating refresh cookie (7 days) with reuse detection.
- Roles and permissions; single protected master admin.
- User statuses: INVITED, ACTIVE, SUSPENDED, DEACTIVATED, DROPPED, with audit log.
- Public joining request, admin follow-up and conversion to subscriber.
- Admin-only subscriber creation with email invite.
- Rate limiting, account lockout, origin check.
- Migrations named `NN-name.sql`; bootstrap and development seed scripts; `Runbook.md`.

**Not yet built**
- UI screens, uploads, in-app notifications, ledger, loans, GraphQL.
