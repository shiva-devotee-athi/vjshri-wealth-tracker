// The API stores integer paise; screens show rupees.
export const fromPaise = (p: number) => `₹${(p / 100).toLocaleString('en-IN')}`;

/** Ledger money columns, in the required admin order. */
export const COLUMNS = [
  ['subscriptionCredit', 'Subscription credit Rs.'],
  ['installmentCredit', 'Installment credit Rs.'],
  ['installmentDebit', 'Installment debit Rs.'],
  ['specialCredit', 'Special credit Rs.'],
  ['specialDebit', 'Special debit Rs.'],
  ['specialInterest', 'Special Interest Rs.'],
  ['lateInterest', 'Late Interest Rs.'],
] as const;

export type Entry = Record<(typeof COLUMNS)[number][0], number> & {
  id: string; userId: string; entryDate: string; weekNumber: number;
  notes: string | null; payer?: string; phone?: string | null;
};
