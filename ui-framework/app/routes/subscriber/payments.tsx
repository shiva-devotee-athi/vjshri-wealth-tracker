import { useMutation, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useState, type FormEvent } from 'react';
import { toast } from 'react-toastify';
import { DataTable, Details, type Column } from '../../components/data-table';
import { Skeleton } from '../../components/loader';
import { Badge, ErrorNote, Field, Modal } from '../../components/ui';
import { api, downloadFile, queryClient } from '../../lib/api';
import { fromPaise } from '../../lib/ledger';

export type Payment = {
  id: string; weekNumber: number; subscription: number; installment: number; late: number;
  method: 'CASH' | 'ONLINE'; paidOn: string; note: string | null; proofPath: string | null;
  status: 'SUBMITTED' | 'ACKNOWLEDGED' | 'REJECTED'; adminNote: string | null; payer?: string;
};
type Due = { weeks: { week: number; subscription: number; installment: number }[]; lateOwed: number };

export const total = (p: Payment) => p.subscription + p.installment + p.late;
export const paymentItems = (p: Payment): [string, React.ReactNode][] => [
  ['Status', <Badge status={p.status} />], ['Week', p.weekNumber], ['Paid on', p.paidOn], ['Method', p.method === 'CASH' ? 'Cash' : 'Online / bank'],
  ['Subscription', fromPaise(p.subscription)], ['Installment', fromPaise(p.installment)], ['Late interest', fromPaise(p.late)],
  ['Subscriber note', p.note || '–'], ['Admin note', p.adminNote || '–'],
];
export const ProofButton = ({ p }: { p: Payment }) =>
  p.proofPath ? (
    <button className="btn quiet" onClick={() => downloadFile(`/payments/${p.id}/proof`, `proof.${p.proofPath!.split('.').pop()}`).catch((e) => toast.error(e.message))}>
      Download proof
    </button>
  ) : null;

const HISTORY: Column<Payment>[] = [
  { key: 'week', label: 'Week', filter: true, value: (p) => p.weekNumber },
  { key: 'on', label: 'Paid on', value: (p) => p.paidOn },
  { key: 'amount', label: 'Amount', num: true, value: total, render: (p) => fromPaise(total(p)) },
  { key: 'status', label: 'Status', filter: true, value: (p) => p.status, render: (p) => <Badge status={p.status} /> },
];

export default function Payments() {
  const due = useQuery({ queryKey: ['due'], queryFn: () => api<Due>('/payments/due') });
  const history = useQuery({ queryKey: ['my-payments'], queryFn: () => api<Payment[]>('/payments/mine') });
  const [paying, setPaying] = useState<Due['weeks'][number]>();
  const [viewing, setViewing] = useState<Payment>();
  const [method, setMethod] = useState('ONLINE');
  const send = useMutation({
    mutationFn: (body: FormData) => api('/payments', 'POST', body),
    onSuccess: () => { toast.success('Sent to the admin for verification'); setPaying(undefined); queryClient.invalidateQueries(); },
  });
  const waiting = (week: number) => history.data?.some((p) => p.weekNumber === week && p.status === 'SUBMITTED');

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    for (const key of ['subscription', 'installment', 'late']) body.set(key, String(Math.round(Number(body.get(key)) * 100)));
    body.set('weekNumber', String(paying!.week));
    const file = body.get('file') as File;
    if (!file.size) body.delete('file');
    send.mutate(body);
  }

  return (
    <>
      <h1>Payments</h1>
      <p className="muted">Pay by bank transfer, any payment app or cash, then report it here. It counts once the admin verifies it.</p>
      <ErrorNote error={due.error ?? history.error} />
      {due.isPending && <Skeleton rows={3} />}
      {due.data?.weeks.length === 0 && <p className="empty">Nothing is due right now.</p>}
      <ul className="cards">
        {due.data?.weeks.map((w) => (
          <li key={w.week} className="card stat">
            <strong>{fromPaise(w.subscription + w.installment)}</strong>Week {w.week}
            <p>{waiting(w.week) ? <Badge status="SUBMITTED" /> : <button className="btn small" onClick={() => { send.reset(); setPaying(w); }}>I have paid</button>}</p>
          </li>
        ))}
      </ul>
      {!!due.data?.lateOwed && <p className="error">Late interest to pay: {fromPaise(due.data.lateOwed)}. Add it to your next payment.</p>}
      <h2>Submitted payments</h2>
      {!!history.data?.length && <DataTable rows={history.data} columns={HISTORY} onRow={setViewing} />}
      {viewing && (
        <Modal drawer title={`Week ${viewing.weekNumber}`} onClose={() => setViewing(undefined)}>
          <Details items={paymentItems(viewing)} />
          <ProofButton p={viewing} />
        </Modal>
      )}
      {paying && (
        <Modal title={`Report payment for week ${paying.week}`} onClose={() => setPaying(undefined)}>
          <form onSubmit={submit}>
            {([['subscription', 'Subscription', paying.subscription], ['installment', 'Installment', paying.installment], ['late', 'Late interest', due.data?.lateOwed ?? 0]] as const).map(([name, label, value]) => (
              <Field key={name} label={`${label} ₹`}><input name={name} type="number" min={0} step="0.01" defaultValue={value / 100} required /></Field>
            ))}
            <Field label="How did you pay?">
              <select name="method" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="ONLINE">Bank transfer / payment app</option>
                <option value="CASH">Cash in person</option>
              </select>
            </Field>
            <Field label="Date paid"><input name="paidOn" type="date" required defaultValue={format(new Date(), 'yyyy-MM-dd')} max={format(new Date(), 'yyyy-MM-dd')} /></Field>
            <Field label={method === 'ONLINE' ? 'Proof (PDF, PNG or JPG, up to 5 MB)' : 'Receipt (optional)'}>
              <input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg" required={method === 'ONLINE'} />
            </Field>
            <Field label={method === 'CASH' ? 'Note (who received it, when)' : 'Note (optional)'}><textarea name="note" rows={2} maxLength={300} required={method === 'CASH'} /></Field>
            <ErrorNote error={send.error} />
            <button className="btn" disabled={send.isPending}>Send for verification</button>
          </form>
        </Modal>
      )}
    </>
  );
}
