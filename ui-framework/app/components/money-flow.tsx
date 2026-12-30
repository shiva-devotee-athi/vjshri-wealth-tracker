import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorNote, Field } from '../components/ui';
import { api } from '../lib/api';
import { fromPaise } from '../lib/ledger';

type Point = { period: number; moneyIn: number; moneyOut: number };

function Flow({ title, data, label }: { title: string; data: Point[]; label: string }) {
  const sum = (k: 'moneyIn' | 'moneyOut') => data.reduce((t, p) => t + p[k], 0);
  return (
    <section className="card">
      <h2>{title}</h2>
      <p>In <strong>{fromPaise(sum('moneyIn'))}</strong> · Out <strong>{fromPaise(sum('moneyOut'))}</strong> · Net <strong>{fromPaise(sum('moneyIn') - sum('moneyOut'))}</strong></p>
      {data.length === 0 ? (
        <p className="empty">No ledger entries for this period.</p>
      ) : (
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.map((p) => ({ ...p, name: `${label}${p.period}` }))}>
              <CartesianGrid vertical={false} stroke="var(--gray-200)" />
              <XAxis dataKey="name" />
              <YAxis tickFormatter={(v: number) => fromPaise(v)} width={80} />
              <Tooltip formatter={(v) => fromPaise(Number(v))} />
              <Legend />
              <Bar dataKey="moneyIn" name="Money in" fill="var(--color-primary)" />
              <Bar dataKey="moneyOut" name="Money out" fill="var(--color-accent)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

export function MoneyFlow() {
  const [year, setYear] = useState(new Date().getFullYear());
  const summary = useQuery({ queryKey: ['summary', year], queryFn: () => api<{ weeks: Point[]; years: Point[] }>(`/ledger/summary?year=${year}`) });
  return (
    <>
      <div className="toolbar">
        <Field label="Chart year">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[-2, -1, 0, 1, 2].map((d) => <option key={d}>{new Date().getFullYear() + d}</option>)}
          </select>
        </Field>
      </div>
      <ErrorNote error={summary.error} />
      {summary.data && (
        <div className="stack">
          <Flow title={`Weekly money flow, ${year}`} data={summary.data.weeks} label="W" />
          <Flow title="Yearly money flow" data={summary.data.years} label="" />
          <p className="muted">Weeks are calendar weeks of the paid date. Money out counts the full loan debit; upfront interest is not subtracted.</p>
        </div>
      )}
    </>
  );
}
