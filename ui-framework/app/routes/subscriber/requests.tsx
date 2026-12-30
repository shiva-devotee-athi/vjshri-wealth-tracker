import { useMutation, useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import type { FormEvent } from 'react';
import { toast } from 'react-toastify';
import { Skeleton } from '../../components/loader';
import { Badge, ErrorNote, Field } from '../../components/ui';
import { api, queryClient } from '../../lib/api';
import { fromPaise } from '../../lib/ledger';

type Mine = {
  cap: number; outstanding: number; available: number; specialUsed: number;
  requests: {
    id: string; amount: number; interest: number; reason: string; status: string; adminNote: string | null;
    sendDetails: string | null; repayBy: string | null; history: { status: string; at: string }[];
  }[];
};
const STEPS = ['REQUESTED', 'VERIFIED', 'PREPARED', 'SENT', 'RECEIVED'];
const title = (s: string) => s[0] + s.slice(1).toLowerCase();

export default function MoneyRequests() {
  const mine = useQuery({ queryKey: ['my-requests'], queryFn: () => api<Mine>('/requests/mine'), refetchInterval: 60_000 });
  const send = useMutation({
    mutationFn: (v: { path: string; body?: unknown }) => api(v.path, 'POST', v.body),
    onSuccess: () => { toast.success('Saved'); queryClient.invalidateQueries(); },
  });
  const data = mine.data;
  const open = data?.requests.some((r) => r.status !== 'RECEIVED' && r.status !== 'REJECTED');

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    send.mutate({ path: '/requests', body: { amount: Math.round(Number(form.get('amount')) * 100), reason: form.get('reason') } });
  }

  return (
    <div className="prose">
      <h1>Request money</h1>
      <ErrorNote error={mine.error ?? send.error} />
      {mine.isPending && <Skeleton rows={3} />}
      {data && (
        <>
          <p>You can request up to <strong>{fromPaise(data.available)}</strong>. Owed now {fromPaise(data.outstanding)} of a {fromPaise(data.cap)} limit. Special offers used: {data.specialUsed} of 2.</p>
          {open ? (
            <p className="empty">You have a request in progress. You can send another after it is completed.</p>
          ) : (
            <form className="card" onSubmit={submit}>
              <Field label="Amount ₹"><input name="amount" type="number" min={100} max={data.available / 100} step="0.01" required /></Field>
              <Field label="Reason"><textarea name="reason" rows={3} minLength={5} maxLength={300} required /></Field>
              <p className="muted">Interest (8%, or 6% on a special offer) is taken from the amount before you get it. You repay the full amount over 10 weeks.</p>
              <button className="btn" disabled={send.isPending || data.available < 10_000}>Send request</button>
            </form>
          )}
          {data.requests.map((r) => (
            <article key={r.id} className="card request">
              <h3>{fromPaise(r.amount)} <Badge status={r.status} /></h3>
              <p>{r.reason}</p>
              {r.status !== 'REJECTED' && (
                <ol className="steps">
                  {STEPS.map((s) => {
                    const done = r.history.find((h) => h.status === s);
                    return <li key={s} className={done ? 'done' : ''}>{title(s)}<small>{done ? format(new Date(done.at), 'd MMM') : ''}</small></li>;
                  })}
                </ol>
              )}
              {r.interest > 0 && <p>You get {fromPaise(r.amount - r.interest)} after {fromPaise(r.interest)} interest.</p>}
              {r.sendDetails && <p>Sent: {r.sendDetails}</p>}
              {r.repayBy && <p>Repay by <strong>{format(parseISO(r.repayBy), 'd MMM yyyy')}</strong></p>}
              {r.adminNote && <p className="note">Admin note: {r.adminNote}</p>}
              {r.status === 'SENT' && (
                <button className="btn" disabled={send.isPending} onClick={() => send.mutate({ path: `/requests/${r.id}/received` })}>I have collected the money</button>
              )}
            </article>
          ))}
        </>
      )}
    </div>
  );
}
