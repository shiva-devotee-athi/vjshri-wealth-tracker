# Master Plan Guide: 52-Week Micro-Subscription & Loan Tracker

## 1. Project Overview & Goal
Build a clean personal/admin tracking system for a **52-week weekly subscription and short-term borrowing model** tailored to local subscribers.

- **Roles:**
  - **Admin:** Creates/manages subscriber plans, records weekly collections, approves/disburses loans and special offers, applies late interest when rules trigger, and views full ledgers.
  - **Subscriber:** Joins a weekly subscription tier, pays weekly installments, requests/repays loans, and views their weekly status and balance summary.
- **Cycle Length:** **52 weeks** (note: a calendar year spans ~52–53 weeks, and "AIR" in your notes likely refers to *Annual / Annualized* or a local calendar convention—keep the **plan cycle locked to Weeks 1–52** so every subscriber has a fixed end date).

---

## 2. Core Financial Rules & Math

### A. Weekly Subscription Tiers
Subscribers pick a fixed weekly amount at enrollment (for example: **₹50, ₹100, ₹150, ₹200, ₹250, ₹300, ₹500**).
- **52-Week Total Principal:** `Weekly_Amount × 52`
  - *Example (₹100/week):* `₹100 × 52 = ₹5,200`
- **End-of-52-Week Maturity Payout:** Principal plus **6%** (confirm in your rules whether 6% is calculated on the `₹5,200` principal or accrued differently; in your example, `₹5,200` + `6% of ₹5,200` (`₹312`) = `₹5,512`).
  - *Note:* Define clearly in your product spec whether the 6% maturity benefit applies only when all 52 weekly subscriptions are completed on time or is pro-rated/forfeited on defaults.

### B. Borrowing Limit (Up to 2× Total 52-Week Subscription)
- **Max Borrowing Capacity:** `2 × (Weekly_Amount × 52)`
  - *Example (₹100/week plan):* Max loan limit = `2 × ₹5,200 = ₹10,400`.
- **Active Exposure Guardrail:** Decide whether `₹10,400` is a **total cumulative limit** across the 52 weeks or the **maximum outstanding loan balance at one time** (e.g., if a subscriber borrows `₹10,400`, repays `₹6,000`, and wants another loan, clarify if remaining capacity is `₹6,000` or `₹0`).

### C. Loan Repayment (Split Over 10 Weeks)
- When a subscriber borrows principal `P` (e.g., `₹10,000`), they repay `P / 10` per week for **10 weeks** (e.g., `₹1,000/week` for 10 weeks = `₹10,000` total principal returned).
- Each week during repayment, the subscriber pays:
  `Weekly Subscription + Weekly Loan Installment (P / 10) + [Any Late Interest if applicable]`

### D. Upfront Interest Deduction (Regular vs. Special)
Interest is **deducted upfront** from the disbursed loan amount rather than added to the 10-week principal repayment schedule:
1. **Regular Loan Interest — 8%:**
   - Borrowed amount `₹10,000` → Deduct `8%` (`₹800`) → Net cash/transfer paid to subscriber = `₹9,200`.
   - Subscriber still repays the full `₹10,000` principal (`₹1,000/week × 10 weeks`).
2. **Special Offer Interest — 6% (Max 2 Times per 52-Week Cycle):**
   - Promotional rate of **6%** instead of 8%, capped at **at most 2 special interest grants per subscriber within a 52-week cycle**.
   - Borrowed amount `₹10,000` → Deduct `6%` (`₹600`) → Net cash/transfer paid to subscriber = `₹9,400`.

### E. Special Credit, Special Debit, and Late Interest
- **Special Credit / Special Debit:** Tracks non-standard or ad-hoc adjustments/special funds/special disbursements outside standard regular-loan math. Keep clear notes/reasons on every entry so audits are effortless.
- **Late Interest:** Applied when a subscriber misses a due date for a weekly subscription or loan installment. Define a grace period (e.g., 0–2 days grace) and a clear formula (e.g., flat fee or percentage per overdue week) so calculations are consistent.

---

## 3. Admin Ledger Columns & Data Structure

Your required column order for the admin view:
1. `Payer` (Subscriber name / ID)
2. `Date` (Transaction or due/payment date)
3. `week` (Cycle week number, `1` to `52`)
4. `#` Row number shown on screen (the earlier `1`–`9` "slots" were row numbers; nothing is stored)
5. `Subscription credit Rs.` (Weekly subscription received, e.g., `100`)
6. `Installment credit Rs.` (Loan repayment installment received, e.g., `1000`)
7. `Installment debit Rs.` (Loan principal issued/debited to borrower, e.g., `10000`)
8. `Special credit Rs.` (Special inflow/credit adjustment)
9. `Special debit Rs.` (Special outflow/debit adjustment)
10. `Special Interest Rs.` (Special interest amount/deduction recorded)
11. `Late Interest Rs.` (Late interest penalty/charge recorded)

### Recommended Database Entities (if building an app or spreadsheet)
- `subscribers`: `id`, `name`, `phone`, `weekly_plan_amount` (`50`, `100`, `150`, `200`, `250`, `300`, `500`), `cycle_start_date`, `status`
- `loans`: `id`, `subscriber_id`, `principal_amount`, `interest_rate` (`0.08` or `0.06`), `is_special_offer` (boolean), `upfront_interest_deducted`, `net_disbursed_amount`, `weekly_installment` (`principal / 10`), `weeks_remaining` (`0–10`), `created_at`
- `ledger_entries`: `id`, `rev`, `subscriber_id`, `entry_date`, `week_number` (`1–52`), `subscription_credit`, `installment_credit`, `installment_debit`, `special_credit`, `special_debit`, `special_interest`, `late_interest`, `notes`

---

## 4. Phased Execution Roadmap

### Phase 1: Rulebook & Edge-Case Lock (Week 1)
- Finalize exact definitions for:
  - Columns `1` through `9`: resolved, they are row numbers.
  - How the 6% end-of-52-week payout behaves if a subscriber misses weeks or takes a loan.
  - Exact `Late Interest` calculation rule and grace period.

### Phase 2: Ledger Prototype & Math Verification (Week 2)
- Build a test sheet or simple database + UI with 3–5 sample subscribers across different weekly tiers (`₹100`, `₹200`, `₹500`).
- Test scenarios:
  - Normal 52-week `₹100` subscriber with no loan (`₹5,200` + `6%`).
  - `₹10,000` regular loan (`₹800` upfront deduction → `₹9,200` payout; `₹1,000/week × 10` weeks).
  - `₹10,000` special loan (`₹600` upfront deduction → `₹9,400` payout; verify counter blocks a 3rd special loan in the same 52-week cycle).
  - Late payment triggering `Late Interest`.

### Phase 3: Admin & Subscriber Views (Weeks 3–4)
- **Admin view:** Full ledger table in your exact column order, filters by week/subscriber/overdue status, loan disbursement calculator, and special-offer counter (`0/2`, `1/2`, `2/2` used).
- **Subscriber view:** Read-only personal summary showing current week, total subscription saved, remaining loan balance & weeks left, special offers remaining, and payment history.

### Phase 4: Small Local Pilot (Weeks 5+)
- Run a small test group first, reconcile every rupee weekly, collect feedback on friction points (payment reminders, late fees, clarity of balances), and refine before expanding.

---

## 5. Progress Log
- [x] 2026-12-26: Password rules; payment proof and admin verification (no payment gateway).
- [ ] Money request flow: requested, verified, prepared, sent, received, repayment deadline. See `application_flow.md`.

- [x] 2026-12-26: Ledger, charts, subscriber dashboard, weekly deadline, late interest, in-app and email notifications.

### Weekly deadline rule (confirm the rate and grace days)
- Deadline: the 7th day of each cycle week, India time, plus `LATE_GRACE_DAYS` (default 0).
- Due: weekly subscription plus loan installment (one tenth of each loan for the 10 weeks after it).
- Any shortfall at the deadline is charged `LATE_INTEREST_PERCENT` (default 2%) of the unpaid amount, once per week, rounded up to a rupee. Only the paid date counts, so recording late does not penalise an on-time payer.
- Weeks with a deadline before `LATE_CHARGE_FROM` (default 2026-12-28) are never charged.
- A charge is an amount owed; money collected is recorded in the ledger's Late Interest column.
- [x] 2026-12-26: Authentication (MFA), roles/permissions, user statuses, joining requests (leads), admin-created subscribers, dev seed, Runbook. **API only.**
- [ ] UI: joining form, sign-in, activation, MFA, lead and subscriber screens.
- [ ] Phase 1 rule lock (slots `1`-`9`, 6% maturity on missed weeks, late interest, borrowing cap) before building ledger and loans.
- [ ] Ledger, loans, uploads, notifications, GraphQL analytics.