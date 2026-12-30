import { useMutation, useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useState, type FormEvent } from 'react';
import { toast } from 'react-toastify';
import { DataTable, Details, type Column } from '../../components/data-table';
import { ErrorNote, Field, Modal } from '../../components/ui';
import { Skeleton } from '../../components/loader';
import { api, queryClient } from '../../lib/api';
import { COLUMNS, fromPaise, type Entry } from '../../lib/ledger';

const money = (key: string, label: string, value: (r: Entry) => number): Column<Entry> =>
  ({ key, label, num: true, value, render: (r) => fromPaise(value(r)) });
const TABLE: Column<Entry>[] = [
  { key: 'payer', label: 'Payer', filter: true, value: (r) => r.payer ?? '' },
  { key: 'date', label: 'Date', value: (r) => r.entryDate, render: (r) => format(parseISO(r.entryDate), 'd MMM yyyy') },
  { key: 'week', label: 'Week', filter: true, value: (r) => r.weekNumber },
  money('in', 'Received', (r) => r.subscriptionCredit + r.installmentCredit + r.specialCredit + r.lateInterest),
  { ...money('out', 'Paid out', (r) => r.installmentDebit + r.specialDebit), wide: true },
  { ...money('late', 'Late interest', (r) => r.lateInterest), wide: true },
];

export default function Ledger() {
  const [filter, setFilter] = useState({ year: String(new Date().getFullYear()), week: '', q: '' });
  const [editing, setEditing] = useState<Entry | 'new'>();
  const [viewing, setViewing] = useState<Entry>();
  const set = (key: keyof typeof filter, value: string) => setFilter((f) => ({ ...f, [key]: value }));
  const params = new URLSearchParams(Object.entries(filter).filter(([, v]) => v));
  const rows = useQuery({ queryKey: ['ledger', filter], queryFn: () => api<Entry[]>(`/ledger/entries?${params}`) });
  const people = useQuery({
    queryKey: ['subscribers', ''],
    queryFn: () => api<{ id: string; name: string; phone: string | null }[]>('/subscribers?limit=100'),
  });
  const save = useMutation({
    mutationFn: (body: unknown) =>
      editing === 'new' ? api('/ledger/entries', 'POST', body) : api(`/ledger/entries/${editing!.id}`, 'PATCH', body),
    onSuccess: () => { toast.success('Entry saved'); setEditing(undefined); queryClient.invalidateQueries(); },
  });
  const check = useMutation({
    mutationFn: () => api<{ charged: number }>('/ledger/late-check', 'POST'),
    onSuccess: (r) => { toast.success(`Late check done: ${r.charged} new charges`); queryClient.invalidateQueries(); },
    onError: (e) => toast.error(e.message),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (k: string) => String(form.get(k) ?? '').trim();
    save.mutate({
      ...(editing === 'new' && { userId: text('userId') }),
      entryDate: text('entryDate'),
      ...(text('weekNumber') && { weekNumber: Number(text('weekNumber')) }),
      ...Object.fromEntries(COLUMNS.map(([k]) => [k, Math.round(Number(text(k)) * 100)])),
      notes: text('notes'), // sent even when empty, so a correction can clear it
    });
  }
  const old = editing === 'new' ? undefined : editing;

  return (
    <>
      <div className="row">
        <h1>Ledger</h1>
        <button className="btn quiet" disabled={check.isPending} onClick={() => check.mutate()}>Check late payments</button>
        <button className="btn" onClick={() => { save.reset(); setEditing('new'); }}>Record entry</button>
      </div>
      <div className="toolbar">
        <Field label="Name or phone"><input type="search" value={filter.q} onChange={(e) => set('q', e.target.value)} /></Field>
        <Field label="Year"><input type="number" min={2000} max={2100} value={filter.year} onChange={(e) => e.target.value.length <= 4 && set('year', e.target.value)} /></Field>
      </div>
      <ErrorNote error={rows.error} />
      {rows.isPending && <Skeleton />}
      {rows.data?.length === 0 && <p className="empty">No entries match. Change the filters or record one.</p>}
      {!!rows.data?.length && <DataTable rows={rows.data} columns={TABLE} onRow={setViewing} />}
      {viewing && (
        <Modal drawer title={viewing.payer ?? 'Entry'} onClose={() => setViewing(undefined)}>
          <Details items={[
            ['Phone', viewing.phone ?? '–'],
            ['Paid date', format(parseISO(viewing.entryDate), 'd MMM yyyy')],
            ['Cycle week', viewing.weekNumber],
            ...COLUMNS.map(([k, label]): [string, string] => [label, fromPaise(viewing[k])]),
            ['Note', viewing.notes || '–'],
          ]} />
          <button className="btn" onClick={() => { save.reset(); setEditing(viewing); setViewing(undefined); }}>Correct entry</button>
        </Modal>
      )}
      {editing && (
        <Modal title={old ? `Correct entry: ${old.payer}` : 'Record entry'} onClose={() => setEditing(undefined)}>
          <form onSubmit={submit}>
            {!old && (
              <Field label="Payer">
                <select name="userId" required>
                  <option value="">Choose a subscriber</option>
                  {people.data?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}
                </select>
              </Field>
            )}
            <Field label="Paid date"><input name="entryDate" type="date" required defaultValue={old?.entryDate ?? format(new Date(), 'yyyy-MM-dd')} /></Field>
            <Field label="Cycle week being paid for (blank: from date)"><input name="weekNumber" type="number" min={1} max={52} defaultValue={old?.weekNumber} /></Field>
            {COLUMNS.map(([k, label]) => (
              <Field key={k} label={label}><input name={k} type="number" min={0} max={1000000} step="0.01" defaultValue={old?.[k] ? old[k] / 100 : ''} /></Field>
            ))}
            <Field label="Note"><input name="notes" maxLength={500} defaultValue={old?.notes ?? ''} /></Field>
            <ErrorNote error={save.error} />
            <button className="btn" disabled={save.isPending}>Save entry</button>
          </form>
        </Modal>
      )}
    </>
  );
}
