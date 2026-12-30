# Application Flow: VJshri WEALTH & MEMBERSHIP

Update this file whenever a flow or status changes.

## 1. Joining (built)
Joining request > admin follows up > converted to subscriber > invite email > password set > sign in.
Password rule: 8+ characters, with uppercase, lowercase, number and special character, no spaces.

## 2. Weekly payment (built)
No payment gateway. The subscriber pays outside the app and reports it.

| Status | Who | What happens |
|---|---|---|
| (due) | System | Subscriber sees the amount per week: subscription, installment, late interest |
| SUBMITTED | Subscriber | Online/bank: proof file required. Cash: note required |
| ACKNOWLEDGED | Admin | Money confirmed; a ledger entry is created with the paid date |
| REJECTED | Admin | Reason required; nothing is added; subscriber may submit again |

- Nothing reaches the ledger before acknowledgement.
- One waiting submission per week.
- The paid date decides lateness, so verify it against the proof. A late interest charge already raised is removed at the next hourly check if the verified date was on time.
- Admins can still record entries directly in the ledger.
- Proofs: PDF, PNG or JPG up to 5 MB, readable only by the owner and admins.

## 3. Money request (built)
| Status | Who | What happens |
|---|---|---|
| REQUESTED | Subscriber | Fills amount and reason |
| VERIFIED | Admin | Eligible; offer chosen: 8% regular or 6% special (max 2 per cycle) |
| REJECTED | Admin | Reason required |
| PREPARED | Admin | Money is being arranged |
| SENT | Admin | Payment details recorded; ledger loan entry created; repayment deadline set |
| RECEIVED | Subscriber | Marks the money as collected |

- Repayment: one tenth per week for 10 weeks. Deadline: end of the 10th week after sending.
- Interest is deducted upfront from the amount sent.
- Working assumption to confirm: the 2x limit (twice the 52-week subscription) applies to the amount outstanding at one time.
- One open request per subscriber.

## 4. Fund analysis (admin)
All figures come from recorded data, so enter your own capital as a special credit.

| Figure | Calculation |
|---|---|
| Cash in hand | Subscription + installment + special credit + late interest, minus loan and special debits, plus upfront interest kept |
| Free to lend | Cash in hand minus approved requests not yet sent |
| Expected in (10 weeks) | 10 weeks of subscriptions plus loans outstanding (assumes everyone pays) |
| Maturity payouts | 52 weeks of savings + 6% for cycles ending within 10 weeks |

Verdict for a request: **Short** if free cash would go below zero; **Tight** if it would fall below a reserve of 20% of members' savings, or could not cover coming maturities; otherwise **Safe**. It advises only; the admin decides. The 20% reserve is a placeholder to confirm.

