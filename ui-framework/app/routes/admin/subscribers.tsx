import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'react-toastify';
import { DataTable, Details, type Column } from '../../components/data-table';
import { Badge, ErrorNote, Field, Modal, PLANS, rupees } from '../../components/ui';
import { Skeleton } from '../../components/loader';
import { api, queryClient } from '../../lib/api';

type Status = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'DROPPED';
type Sub = { id: string; name: string; email: string; phone: string | null; status: Status; weeklyPlanAmount: number; cycleStartDate: string };
const NEXT: Record<Status, Status[]> = {
  INVITED: ['DEACTIVATED', 'DROPPED'], ACTIVE: ['SUSPENDED', 'DEACTIVATED', 'DROPPED'],
  SUSPENDED: ['ACTIVE', 'DEACTIVATED', 'DROPPED'], DEACTIVATED: ['ACTIVE', 'DROPPED'], DROPPED: [],
};
const title = (s: string) => s[0] + s.slice(1).toLowerCase();
type Dialog = { kind: 'add' } | { kind: 'status' | 'invite'; sub: Sub };
const TABLE: Column<Sub>[] = [
  { key: 'name', label: 'Name', value: (s) => s.name },
  { key: 'phone', label: 'Phone', wide: true, value: (s) => s.phone ?? '' },
  { key: 'weekly', label: 'Weekly', num: true, filter: true, value: (s) => s.weeklyPlanAmount, render: (s) => rupees(s.weeklyPlanAmount) },
  { key: 'status', label: 'Status', filter: true, value: (s) => title(s.status), render: (s) => <Badge status={s.status} /> },
];

export default function Subscribers() {
  const [viewing, setViewing] = useState<Sub>();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const list = useQuery({
    queryKey: ['subscribers', 'all'],
    queryFn: () => api<Sub[]>('/subscribers?limit=1000'),
  });
  const save = useMutation({
    mutationFn: (v: { path: string; method: string; body?: unknown }) => api<{ inviteEmailSent?: boolean }>(v.path, v.method, v.body),
    onSuccess: (r) => {
      if (r.inviteEmailSent === false) toast.warn('Saved, but the invite email failed. Try “New invite”');
      else toast.success('Saved');
      setDialog(undefined);
      queryClient.invalidateQueries();
    },
  });
  const shown = list.data?.filter((s) => `${s.name} ${s.email} ${s.phone}`.toLowerCase().includes(search.toLowerCase()));
  const open = (d: Dialog) => { save.reset(); setViewing(undefined); setDialog(d); };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (dialog?.kind === 'add') {
      save.mutate({ path: '/subscribers', method: 'POST', body: { ...v, weeklyPlanAmount: Number(v.weeklyPlanAmount) } });
    } else if (dialog?.kind === 'status') {
      save.mutate({ path: `/subscribers/${dialog.sub.id}/status`, method: 'PATCH', body: v });
    } else if (dialog) {
      save.mutate({ path: `/subscribers/${dialog.sub.id}/reset-access`, method: 'POST' });
    }
  }

  return (
    <>
      <div className="row">
        <h1>Subscribers</h1>
        <button className="btn" onClick={() => open({ kind: 'add' })}>Add subscriber</button>
      </div>
      <div className="toolbar">
      <Field label="Search"><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or phone" /></Field>
      </div>
      <ErrorNote error={list.error} />
      {list.isPending && <Skeleton />}
      {shown?.length === 0 && <p className="empty">No matching subscribers. Add one, or convert a joining request.</p>}
      {!!shown?.length && <DataTable rows={shown} columns={TABLE} onRow={setViewing} />}
      {viewing && (
        <Modal drawer title={viewing.name} onClose={() => setViewing(undefined)}>
          <Details items={[
            ['Status', <Badge status={viewing.status} />],
            ['Email', viewing.email],
            ['Phone', viewing.phone ?? '–'],
            ['Weekly amount', rupees(viewing.weeklyPlanAmount)],
            ['Cycle starts', viewing.cycleStartDate],
          ]} />
          {NEXT[viewing.status].length > 0 && <button className="btn" onClick={() => open({ kind: 'status', sub: viewing })}>Change status</button>}
          {viewing.status !== 'SUSPENDED' && viewing.status !== 'DROPPED' && (
            <button className="btn quiet" onClick={() => open({ kind: 'invite', sub: viewing })}>New invite</button>
          )}
        </Modal>
      )}
      {dialog && (
        <Modal
          title={dialog.kind === 'add' ? 'Add subscriber' : dialog.kind === 'status' ? `Change status: ${dialog.sub.name}` : `New invite for ${dialog.sub.name}`}
          onClose={() => setDialog(undefined)}
        >
          <form onSubmit={submit}>
            {dialog.kind === 'add' && (
              <>
                <Field label="Name"><input name="name" required minLength={2} /></Field>
                <Field label="Email"><input name="email" type="email" required /></Field>
                <Field label="Phone"><input name="phone" type="tel" required pattern="\+?[0-9 \-]{7,16}" /></Field>
                <Field label="Weekly amount">
                  <select name="weeklyPlanAmount" defaultValue={100}>{PLANS.map((p) => <option key={p} value={p}>{rupees(p)}</option>)}</select>
                </Field>
                <Field label="Cycle start date"><input name="cycleStartDate" type="date" required /></Field>
              </>
            )}
            {dialog.kind === 'status' && (
              <>
                <Field label="New status">
                  <select name="status">{NEXT[dialog.sub.status].map((s) => <option key={s} value={s}>{title(s)}</option>)}</select>
                </Field>
                <Field label="Reason"><input name="reason" required minLength={3} maxLength={300} /></Field>
                <p className="muted">Any status except Active signs the user out. Dropped cannot be undone.</p>
              </>
            )}
            {dialog.kind === 'invite' && <p>This removes their password and authenticator, signs them out and emails a new invite.</p>}
            <ErrorNote error={save.error} />
            <button className="btn" disabled={save.isPending}>
              {dialog.kind === 'add' ? 'Add and send invite' : dialog.kind === 'status' ? 'Change status' : 'Send new invite'}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
