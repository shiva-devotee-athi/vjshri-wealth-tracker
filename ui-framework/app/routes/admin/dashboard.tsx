import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { MoneyFlow } from '../../components/money-flow';
import { Fund } from './requests';
import { ErrorNote } from '../../components/ui';
import { api } from '../../lib/api';

const STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED', 'DEACTIVATED', 'DROPPED'];
const count = (n?: number) => (n === undefined ? '…' : n >= 100 ? '100+' : n);

export default function Overview() {
  const subs = useQuery({ queryKey: ['subscribers', ''], queryFn: () => api<{ status: string; weeklyPlanAmount: number }[]>('/subscribers?limit=100') });
  const fresh = useQuery({ queryKey: ['leads', 'NEW'], queryFn: () => api<unknown[]>('/leads?limit=100&status=NEW') });
  const contacted = useQuery({ queryKey: ['leads', 'CONTACTED'], queryFn: () => api<unknown[]>('/leads?limit=100&status=CONTACTED') });
  const active = subs.data?.filter((s) => s.status === 'ACTIVE');
  const weekly = active?.reduce((sum, s) => sum + s.weeklyPlanAmount, 0);

  return (
    <>
      <h1>Overview</h1>
      <ErrorNote error={subs.error ?? fresh.error ?? contacted.error} />
      <div className="cards">
        <Link className="card stat" to="/admin/leads"><strong>{count(fresh.data?.length)}</strong>New requests</Link>
        <Link className="card stat" to="/admin/leads"><strong>{count(contacted.data?.length)}</strong>Waiting after contact</Link>
        <Link className="card stat" to="/admin/subscribers"><strong>{count(active?.length)}</strong>Active subscribers</Link>
        <div className="card stat"><strong>{weekly === undefined ? '…' : `₹${weekly.toLocaleString('en-IN')}`}</strong>Expected each week from active plans</div>
      </div>
      <Fund />
      <MoneyFlow />
      <section className="card prose">
        <h2>Subscribers by status</h2>
        {STATUSES.map((s) => {
          const n = subs.data?.filter((x) => x.status === s).length ?? 0;
          return (
            <label key={s} className="meter">
              <span>{s[0] + s.slice(1).toLowerCase()}</span>
              <progress max={subs.data?.length || 1} value={n} />
              <span>{n}</span>
            </label>
          );
        })}
        {(subs.data?.length ?? 0) >= 100 && <p className="muted">Figures cover the newest 100 subscribers.</p>}
      </section>
    </>
  );
}
