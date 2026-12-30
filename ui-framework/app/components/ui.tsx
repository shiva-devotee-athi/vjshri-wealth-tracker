import { useEffect, useRef, type ReactNode } from 'react';
import { Logo } from './logo';

export const PLANS = [50, 100, 150, 200, 250, 300, 500];
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
export const PHONE = /^\+?[0-9 -]{7,16}$/;

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error && <small role="alert">{error}</small>}
    </label>
  );
}

export const ErrorNote = ({ error }: { error: Error | null }) =>
  error ? <p className="error" role="alert">{error.message}</p> : null;

export const Badge = ({ status }: { status: string }) => (
  <span className={`badge ${status.toLowerCase()}`}>{status[0] + status.slice(1).toLowerCase()}</span>
);

/** The 52-week cycle, one square per week. */
export const Weeks = () => (
  <div className="weeks" role="img" aria-label="52 weekly payments in one cycle">
    {Array.from({ length: 52 }, (_, i) => <i key={i} />)}
  </div>
);

export function Modal({ title, onClose, children, drawer }: { title: string; onClose: () => void; children: ReactNode; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className={drawer ? 'drawer' : undefined}
      // A press on the backdrop lands on the dialog itself but outside its box
      onMouseDown={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const outside = e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
        if (e.target === e.currentTarget && outside) e.currentTarget.close();
      }}
    >
      <h2>{title}</h2>
      {children}
      <button type="button" className="btn quiet" onClick={onClose}>{drawer ? 'Close' : 'Cancel'}</button>
    </dialog>
  );
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="split">
      <aside>
        <Logo />
        <p className="pitch">Save every week for 52 weeks.</p>
        <Weeks />
      </aside>
      <section>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}
