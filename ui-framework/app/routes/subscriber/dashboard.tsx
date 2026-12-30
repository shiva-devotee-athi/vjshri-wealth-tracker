import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { motion, MotionConfig } from 'motion/react';
import { useState } from 'react';
import { DataTable, Details, type Column } from '../../components/data-table';
import { ErrorNote, Modal } from '../../components/ui';
import { Skeleton } from '../../components/loader';
import { api, useAuth } from '../../lib/api';
import { COLUMNS, fromPaise, type Entry } from '../../lib/ledger';

type Charge = { id: string; weekNumber: number; deadline: string; unpaid: number; amount: number };
type Mine = { plan: { weeklyPlanAmount: number; cycleStartDate: string } | null; entries: Entry[]; charges: Charge[] };
const rise = (i: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay: i * 0.08 } });

const HISTORY: Column<Entry>[] = [
  { key: 'date', label: 'Paid date', value: (e) => e.entryDate, render: (e) => format(parseISO(e.entryDate), 'd MMM yyyy') },
  { key: 'week', label: 'Week', filter: true, value: (e) => e.weekNumber },
  { key: 'paid', label: 'Paid', num: true, value: (e) => e.subscriptionCredit + e.installmentCredit + e.lateInterest, render: (e) => fromPaise(e.subscriptionCredit + e.installmentCredit + e.lateInterest) },
  { key: 'late', label: 'Late interest', num: true, wide: true, value: (e) => e.lateInterest, render: (e) => fromPaise(e.lateInterest) },
];

export default function Dashboard() {
  const [viewing, setViewing] = useState<Entry>();
  const user = useAuth((s) => s.user);
  const mine = useQuery({ queryKey: ['mine'], queryFn: () => api<Mine>('/ledger/me') });
  const { plan, entries = [], charges = [] } = mine.data ?? {};
  const sum = (k: (typeof COLUMNS)[number][0]) => entries.reduce((t, e) => t + e[k], 0);
  const weekly = (plan?.weeklyPlanAmount ?? 0) * 100; // paise
  const target = weekly * 52;
  const saved = sum('subscriptionCredit');
  const paidIn = new Map<number, number>();
  entries.forEach((e) => paidIn.set(e.weekNumber, (paidIn.get(e.weekNumber) ?? 0) + e.subscriptionCredit));
  const isPaid = (week: number) => weekly > 0 && (paidIn.get(week) ?? 0) >= weekly;
  const paidWeeks = Array.from({ length: 52 }, (_, i) => i + 1).filter(isPaid).length;
  const stats = [
    ['Saved so far', fromPaise(saved)],
    ['52-week target', fromPaise(target)],
    ['Weeks fully paid', `${paidWeeks} of 52`],
    ['Loan still to repay', fromPaise(Math.max(0, sum('installmentDebit') - sum('installmentCredit')))],
    ['Late interest still to pay', fromPaise(Math.max(0, charges.reduce((t, c) => t + c.amount, 0) - sum('lateInterest')))],
  ];

  return (
    <MotionConfig reducedMotion="user">
      <h1>Welcome, {user?.name}</h1>
      <ErrorNote error={mine.error} />
      {mine.isPending && <Skeleton rows={5} />}
      {plan && (
        <>
          <p>{fromPaise(weekly)} a week, started {format(parseISO(plan.cycleStartDate), 'd MMM yyyy')}</p>
          <div className="cards">
            {stats.map(([label, value], i) => (
              <motion.div key={label} className="card stat" {...rise(i)}><strong>{value}</strong>{label}</motion.div>
            ))}
          </div>
          <motion.section className="card prose" {...rise(5)}>
            <h2>Your 52 weeks</h2>
            <progress max={target || 1} value={saved} aria-label="Saved towards target" />
            <div className="weeks">
              {Array.from({ length: 52 }, (_, i) => (
                <motion.i
                  key={i}
                  className={isPaid(i + 1) ? undefined : 'todo'}
                  title={`Week ${i + 1}: ${isPaid(i + 1) ? 'paid' : 'not fully paid'}`}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: i * 0.012 }}
                />
              ))}
            </div>
            <p className="muted">Filled squares are fully paid weeks.</p>
          </motion.section>
          {charges.length > 0 && (
            <section className="card prose">
              <h2>Missed deadlines</h2>
              {charges.map((c) => (
                <p key={c.id}>Week {c.weekNumber}: {fromPaise(c.unpaid)} unpaid on {format(parseISO(c.deadline), 'd MMM yyyy')}, late interest {fromPaise(c.amount)}</p>
              ))}
            </section>
          )}
          <h2>Payment history</h2>
          {entries.length === 0 ? (
            <p className="empty">No payments recorded yet. They appear here once the admin records them.</p>
          ) : (
            <motion.div {...rise(6)}>
              <DataTable rows={entries} columns={HISTORY} onRow={setViewing} />
            </motion.div>
          )}
          {viewing && (
            <Modal drawer title={`Week ${viewing.weekNumber}`} onClose={() => setViewing(undefined)}>
              <Details items={[
                ['Paid date', format(parseISO(viewing.entryDate), 'd MMM yyyy')],
                ...COLUMNS.map(([k, label]): [string, string] => [label, fromPaise(viewing[k])]),
                ['Note', viewing.notes || '–'],
              ]} />
            </Modal>
          )}
        </>
      )}
    </MotionConfig>
  );
}
