# Master UI Guidance: Screens, Workflows & User Experience

## 1. Core Roles & Navigation Map
- **Shared Routes:**
  - `/login` — Sign-in screen with role-aware redirect (`/admin/dashboard` vs. `/subscriber/dashboard`).
  - `/notifications` — Dedicated **In-App Notification Page** with filter (`All` | `Unread`), mark-as-read / mark-all-read actions, timestamp, and deep links to the related subscriber, loan, or ledger row.
  - `/profile` — Avatar upload & preview, account info, and ID proof upload/status view.
- **Admin Routes:**
  - `/admin/dashboard` — GraphQL-powered overview: active subscribers, total 52-week subscription pool, active loans & 10-week repayment progress, special-offer usage (`0/2`, `1/2`, `2/2`), late interest totals, and recent notifications.
  - `/admin/subscribers` — Create and manage subscribers, choose weekly tier (`₹50`–`₹500`), inspect uploaded avatar and ID proof verification status.
  - `/admin/ledger` — Full **Admin Ledger Matrix & Table** ordered with:
    `Payer` | `Date` | `week` | `Subscription credit Rs.` | `Installment credit Rs.` | `Installment debit Rs.` | `Special credit Rs.` | `Special debit Rs.` | `Special Interest Rs.` | `Late Interest Rs.`
  - `/admin/loans` — Loan origination & repayment console showing borrowing cap (`2×` 52-week subscription), upfront interest preview (**8% regular** vs. **6% special**, max **2 times** per 52-week cycle), net payout (`principal - interest`), and `principal / 10` weekly installment schedule.
- **Subscriber Routes:**
  - `/subscriber/dashboard` — Current week (`1–52`), total subscription paid vs. 52-week target & projected `6%` maturity payout, remaining borrowing limit, active 10-week loan balance, and remaining special offers (`out of 2`).
  - `/subscriber/ledger` — Read-only view of personal weekly payments, loan installments, and interest/late entries.

---

## 2. Key UX Details for Financial Clarity
- **Upfront Loan Calculator Preview:** Before submitting a loan, show borrowers/admins a clear breakdown:
  - Gross Loan Principal (e.g., `₹10,000`)
  - Interest Rate (`8%` Regular or `6%` Special) & Upfront Deduction (`₹800` or `₹600`)
  - Net Cash Disbursed (`₹9,200` or `₹9,400`)
  - Weekly Repayment (`₹1,000/week × 10 weeks`) + Weekly Subscription (e.g., `₹100/week`)
- **`#` Clarity:** `#` is the on-screen row number; a note above the table explains that counts corrections.
- **Notifications Page:** Keep `/notifications` easy to scan with unread count indicators, event categories (Subscription Due, Loan Disbursed, Special Offer Used, Late Interest Applied, Cycle Completed), and quick navigation to the relevant record.

---

## 3. Auth & Onboarding Screens (API ready, UI pending)
- `/join` (public): name, email, phone, preferred amount, message; hidden honeypot field `website`.
- `/activate?token=`: set a password (12+ characters).
- `/login`: email and password; a 6-digit or recovery code only if the user turned MFA on.
- `/security`: optional authenticator setup and removal (password required); recovery codes shown once.
- `/admin/leads`: follow up (contacted / rejected) and convert with plan amount and cycle start date.
- `/admin/subscribers`: status badges, status change with a required reason, reset access.

---

## 4. Built (2026-12-26)
- `/`, `/login`, `/activate`, `/admin/dashboard` (REST counts until GraphQL exists), `/admin/leads` (search, filter, follow-up notes, convert), `/admin/subscribers` (search, filter, add, status, new invite), `/subscriber/dashboard` (profile).
- Not built: QR code for MFA, notifications, profile uploads, ledger, loans.
- Colours and CSS rules: `design_system.md`.