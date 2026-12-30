import { useMutation, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useState, type FormEvent } from 'react';
import { toast } from 'react-toastify';
import { ErrorNote, Badge, Field, Modal, PLANS, rupees } from '../../components/ui';
import { Skeleton } from '../../components/loader';
import { api, queryClient } from '../../lib/api';

type Lead = {
  id: string; name: string; email: string; phone: string; preferredAmount: number | null;
  message: string | null; adminNotes: string | null; status: 'NEW' | 'CONTACTED' | 'CONVERTED' | 'REJECTED'; createdAt: string;
};
const FILTERS = ['', 'NEW', 'CONTACTED', 'CONVERTED', 'REJECTED'];
const reload = () => queryClient.invalidateQueries();

export default function Leads() {
  const [status, setStatus] = useState('NEW');
  const [converting, setConverting] = useState<Lead>();
  const [following, setFollowing] = useState<Lead>();
  const [search, setSearch] = useState('');
  const leads = useQuery({
    queryKey: ['leads', status],
    queryFn: () => api<Lead[]>(`/leads?limit=100${status && `&status=${status}`}`),
  });
  const update = useMutation({
    mutationFn: (body: unknown) => api(`/leads/${following!.id}`, 'PATCH', body),
    onSuccess: () => { toast.success('Request updated'); setFollowing(undefined); reload(); },
  });
  const shown = leads.data?.filter((l) => `${l.name} ${l.email} ${l.phone}`.toLowerCase().includes(search.toLowerCase()));
  function follow(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    update.mutate(Object.fromEntries(new FormData(e.currentTarget)));
  }
  const convert = useMutation({
    mutationFn: (body: unknown) => api<{ inviteEmailSent: boolean }>(`/leads/${converting!.id}/convert`, 'POST', body),
    onSuccess: (r) => {
      if (r.inviteEmailSent) toast.success('Subscriber created and invite sent');
      else toast.warn('Subscriber created, but the invite email failed. Use “New invite” on Subscribers');
      setConverting(undefined);
      reload();
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    convert.mutate({ weeklyPlanAmount: Number(data.get('amount')), cycleStartDate: data.get('date') });
  }

  return (
    <>
      <h1>Joining requests</h1>
      <div className="toolbar">
        <Field label="Search"><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or phone" /></Field>
        <div className="filters">
        {FILTERS.map((f) => (
          <button key={f} className={f === status ? 'chip on' : 'chip'} aria-pressed={f === status} onClick={() => setStatus(f)}>
            {f ? f[0] + f.slice(1).toLowerCase() : 'All'}
          </button>
        ))}
        </div>
      </div>
      <ErrorNote error={leads.error} />
      {leads.isPending && <Skeleton rows={4} />}
      {shown?.length === 0 && <p className="empty">No matching requests. New ones arrive from the home page form.</p>}
      <ul className="cards">
        {shown?.map((l) => (
          <li key={l.id} className="card">
            <h3>{l.name} <Badge status={l.status} /></h3>
            <p><a href={`tel:${l.phone}`}>{l.phone}</a><br /><a href={`mailto:${l.email}`}>{l.email}</a></p>
            {l.preferredAmount && <p>Wants {rupees(l.preferredAmount)} a week</p>}
            {l.message && <p>{l.message}</p>}
            {l.adminNotes && <p className="note">Your note: {l.adminNotes}</p>}
            <p className="muted">Received {format(new Date(l.createdAt), 'd MMM yyyy')}</p>
            {(l.status === 'NEW' || l.status === 'CONTACTED') && (
              <div className="actions">
                <button className="btn small" onClick={() => { convert.reset(); setConverting(l); }}>Convert</button>
                <button className="btn quiet small" onClick={() => { update.reset(); setFollowing(l); }}>Follow up</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {following && (
        <Modal title={`Follow up with ${following.name}`} onClose={() => setFollowing(undefined)}>
          <form onSubmit={follow}>
            <Field label="Result">
              <select name="status"><option value="CONTACTED">Contacted</option><option value="REJECTED">Rejected</option></select>
            </Field>
            <Field label="Note"><textarea name="adminNotes" rows={3} maxLength={1000} defaultValue={following.adminNotes ?? ''} /></Field>
            <ErrorNote error={update.error} />
            <button className="btn" disabled={update.isPending}>Save follow-up</button>
          </form>
        </Modal>
      )}
      {converting && (
        <Modal title={`Add ${converting.name} as subscriber`} onClose={() => setConverting(undefined)}>
          <form onSubmit={submit}>
            <Field label="Weekly amount">
              <select name="amount" defaultValue={converting.preferredAmount ?? 100}>
                {PLANS.map((p) => <option key={p} value={p}>{rupees(p)}</option>)}
              </select>
            </Field>
            <Field label="Cycle start date"><input type="date" name="date" required /></Field>
            <ErrorNote error={convert.error} />
            <button className="btn" disabled={convert.isPending}>Create and send invite</button>
          </form>
        </Modal>
      )}
    </>
  );
}
