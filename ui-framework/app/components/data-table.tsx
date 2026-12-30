import { ArrowDown, ArrowUp, ArrowUpDown, Filter } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

export const PAGE_SIZE = 20;

export type Column<T> = {
  key: string;
  label: string;
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
  num?: boolean;
  filter?: boolean;
  wide?: boolean; // hidden on small screens (still shown in the drawer)
};

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="pager">
      <span className="muted">{total === 0 ? 'No rows' : `${page * PAGE_SIZE + 1}–${Math.min(total, (page + 1) * PAGE_SIZE)} of ${total}`}</span>
      <button className="btn quiet small" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page + 1} of {pages}</span>
      <button className="btn quiet small" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

/** Sorting, checkbox filters and 20 rows per page. Selecting a row hands it to the caller's drawer. */
export function DataTable<T extends { id: string }>({ rows, columns, onRow }: { rows: T[]; columns: Column<T>[]; onRow: (row: T) => void }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>();
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [page, setPage] = useState(0);

  // <details> does not close by itself: close filter menus on an outside press or Escape
  useEffect(() => {
    const close = (e: Event) =>
      document.querySelectorAll<HTMLDetailsElement>('details.filter[open]').forEach((menu) => {
        if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.contains(e.target as Node)) menu.open = false;
      });
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  const filtered = rows.filter((r) => columns.every((c) => !picked[c.key]?.length || picked[c.key].includes(String(c.value(r)))));
  const sorter = columns.find((c) => c.key === sort?.key);
  if (sorter) {
    filtered.sort((a, b) => sort!.dir * String(sorter.value(a)).localeCompare(String(sorter.value(b)), 'en', { numeric: true }));
  }
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));

  function toggle(key: string, value: string) {
    const now = picked[key] ?? [];
    setPicked({ ...picked, [key]: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] });
    setPage(0);
  }

  return (
    <>
      <div className="filters">
        {columns.filter((c) => c.filter).map((c) => (
          <details key={c.key} className="filter">
            <summary><Filter size={14} aria-hidden /> {c.label}{!!picked[c.key]?.length && ` (${picked[c.key].length})`}</summary>
            <div>
              {[...new Set(rows.map((r) => String(c.value(r))))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((v) => (
                <label key={v} className="check">
                  <input type="checkbox" checked={picked[c.key]?.includes(v) ?? false} onChange={() => toggle(c.key, v)} />
                  {v}
                </label>
              ))}
            </div>
          </details>
        ))}
        {Object.values(picked).some((v) => v.length) && <button className="link" onClick={() => setPicked({})}>Clear filters</button>}
      </div>
      <div className="table">
        <table>
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key ? sort.dir : 0;
                const Icon = active === 1 ? ArrowUp : active === -1 ? ArrowDown : ArrowUpDown;
                return (
                  <th key={c.key} className={`${c.num ? 'num' : ''} ${c.wide ? 'wide' : ''}`} aria-sort={active === 1 ? 'ascending' : active === -1 ? 'descending' : 'none'}>
                    <button onClick={() => { setSort({ key: c.key, dir: active === 1 ? -1 : 1 }); setPage(0); }}>
                      {c.label} <Icon size={13} aria-hidden />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((r) => (
              <tr key={r.id} tabIndex={0} onClick={() => onRow(r)} onKeyDown={(e) => e.key === 'Enter' && onRow(r)}>
                {columns.map((c) => (
                  <td key={c.key} className={`${c.num ? 'num' : ''} ${c.wide ? 'wide' : ''}`}>{c.render ? c.render(r) : c.value(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={current} total={filtered.length} onPage={setPage} />
    </>
  );
}

/** Label and value pairs for the drawer. */
export const Details = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="details">
    {items.map(([label, value]) => (
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
    ))}
  </dl>
);
