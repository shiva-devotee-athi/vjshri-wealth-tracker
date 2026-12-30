import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'react-toastify';
import { DataTable, Details, type Column } from '../../components/data-table';
import { Skeleton } from '../../components/loader';
import { Badge, ErrorNote, Field, Modal } from '../../components/ui';
import { api, queryClient } from '../../lib/api';
import { fromPaise } from '../../lib/ledger';

type Row = {
  id: string; name: string; phone: string | null; amount: number; reason: string; interest: number;
  status: string; offer: string | null; adminNote: string | null; sendDetails: string | null; repayBy: string | null;
};
type FundData = { inHand: number; committed: number; available: number; outstanding: number; memberSavings: number; expectedIn: number; maturing: number };
type Analysis = {
  offers: { offer: 'REGULAR' | 'SPECIAL'; net: number; after: number; reserve: number; verdict: 'SAFE' | 'TIGHT' | 'SHORT' }[];
  cap: number; outstanding: number; specialUsed: number; withinCap: boolean;
};
const ADVICE = {
  SAFE: 'Safe: the fund covers it and keeps the reserve.',
  TIGHT: 'Tight: you can pay, but the reserve or upcoming maturities are at risk.',
  SHORT: 'Short: there is not enough cash in hand.',
};

export function Fund() {
  const fund = useQuery({ queryKey: ['fund'], queryFn: () => api<FundData>('/requests/fund') });
  const f = fund.data;
  if (!f) return fund.error ? <ErrorNote error={fund.error} /> : <Skeleton rows={2} />;
  const cards: [string, number][] = [
    ['Cash in hand (from records)', f.inHand],
    ['Approved, not yet sent', f.committed],
    ['Free to lend', f.available],
    ['Loans still to be repaid', f.outstanding],
    ['Members’ savings held', f.memberSavings],
    ['Expected in, next 10 weeks', f.expectedIn],
    ['Maturity payouts, next 10 weeks', f.maturing],
  ];
  return (
    <div className="cards">
      {cards.map(([label, value]) => <div key={label} className="card stat"><strong>{fromPaise(value)}</strong>{label}</div>)}
    </div>
  );
}

const TABLE: Column<Row>[] = [
  { key: 'name', label: 'Name', filter: true, value: (r) => r.name },
  { key: 'amount', label: 'Amount', num: true, value: (r) => r.amount, render: (r) => fromPaise(r.amount) },
  { key: 'status', label: 'Status', filter: true, value: (r) => r.status, render: (r) => <Badge status={r.status} /> },
];

function Review({ row, onClose }: { row: Row; onClose: () => void }) {
  const [offer, setOffer] = useState<'REGULAR' | 'SPECIAL'>('REGULAR');
  const analysis = useQuery({ queryKey: ['analysis', row.id, row.status], queryFn: () => api<Analysis>(`/requests/${row.id}/analysis`) });
  const advance = useMutation({
    mutationFn: (body: unknown) => api(`/requests/${row.id}/advance`, 'POST', body),
    onSuccess: () => { toast.success('Request updated'); onClose(); queryClient.invalidateQueries(); },
  });
  const next = ({ REQUESTED: 'VERIFIED', VERIFIED: 'PREPARED', PREPARED: 'SENT' } as Record<string, string>)[row.status];
  const a = analysis.data;
  const chosen = a?.offers.find((o) => o.offer === (row.offer ?? offer));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const rejected = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'reject';
    const data = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v));
    advance.mutate({ ...data, status: rejected ? 'REJECTED' : next, ...(next === 'VERIFIED' && !rejected && { offer }) });
  }

  return (
    <Modal drawer title={row.name} onClose={onClose}>
      <Details items={[
        ['Status', <Badge status={row.status} />], ['Phone', row.phone ?? '–'], ['Requested', fromPaise(row.amount)], ['Reason', row.reason],
        ['Offer', row.offer ?? '–'], ['Sent by', row.sendDetails ?? '–'], ['Repay by', row.repayBy ?? '–'], ['Note', row.adminNote ?? '–'],
      ]} />
      <ErrorNote error={analysis.error} />
      {next && a && chosen && (
        <>
          {next === 'VERIFIED' && (
            <Field label="Interest offer">
              <select value={offer} onChange={(e) => setOffer(e.target.value as typeof offer)}>
                <option value="REGULAR">Regular 8%</option>
                <option value="SPECIAL" disabled={a.specialUsed >= 2}>Special 6% ({a.specialUsed} of 2 used)</option>
              </select>
            </Field>
          )}
          <p className={`verdict ${chosen.verdict.toLowerCase()}`} role="status">{ADVICE[chosen.verdict]}</p>
          <Details items={[
            ['To hand over', fromPaise(chosen.net)],
            ['Free cash afterwards', fromPaise(chosen.after)],
            ['Reserve to keep', fromPaise(chosen.reserve)],
            ['Owed now / limit', `${fromPaise(a.outstanding)} / ${fromPaise(a.cap)}`],
          ]} />
          {!a.withinCap && <p className="error">This request is over the borrowing limit.</p>}
          <form onSubmit={submit}>
            {next === 'SENT' && <Field label="Payment details (bank reference, or cash received by)"><input name="sendDetails" maxLength={300} /></Field>}
            <Field label="Note to subscriber (required to reject)"><input name="note" maxLength={300} /></Field>
            <ErrorNote error={advance.error} />
            <button className="btn" value="next" disabled={advance.isPending}>
              {next === 'VERIFIED' ? 'Approve' : next === 'PREPARED' ? 'Mark money prepared' : 'Mark money sent'}
            </button>
            <button className="btn quiet" value="reject" disabled={advance.isPending}>Reject</button>
          </form>
        </>
      )}
    </Modal>
  );
}

export default function Requests() {
  const list = useQuery({ queryKey: ['requests'], queryFn: () => api<Row[]>('/requests'), refetchInterval: 60_000 });
  const [viewing, setViewing] = useState<Row>();
  return (
    <>
      <h1>Money requests</h1>
      <Fund />
      <p className="muted">Based only on recorded ledger entries. Record your own capital as a special credit so it counts.</p>
      <ErrorNote error={list.error} />
      {list.isPending && <Skeleton />}
      {list.data?.length === 0 && <p className="empty">No money requests yet.</p>}
      {!!list.data?.length && <DataTable rows={list.data} columns={TABLE} onRow={setViewing} />}
      {viewing && <Review row={viewing} onClose={() => setViewing(undefined)} />}
    </>
  );
}
