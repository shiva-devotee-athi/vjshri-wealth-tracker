import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Bell, LayoutDashboard, LogOut, Shield, Table, UserPlus, Users, Wallet, type LucideIcon } from 'lucide-react';
import { NavLink, Outlet, redirect, useNavigate } from 'react-router';
import { clearSession, homeFor, refresh, useAuth } from '../lib/api';
import { noticesQuery } from '../routes/shared/notifications';
import { Logo } from './logo';

export async function clientLoader({ request }: { request: Request }) {
  if (!useAuth.getState().user) await refresh();
  const { user } = useAuth.getState();
  if (!user) throw redirect('/login');
  const { pathname } = new URL(request.url);
  const needs = pathname.startsWith('/admin') ? 'ADMIN' : 'SUBSCRIBER';
  if (!['/notifications', '/security'].includes(pathname) && user.role !== needs) throw redirect(homeFor(user.role));
  return null;
}

type Item = [to: string, label: string, icon: LucideIcon];
const ADMIN: Item[] = [
  ['/admin/dashboard', 'Overview', LayoutDashboard],
  ['/admin/ledger', 'Ledger', Table],
  ['/admin/payments', 'Verify payments', BadgeCheck],
  ['/admin/requests', 'Money requests', Wallet],
  ['/admin/subscribers', 'Subscribers', Users],
  ['/admin/leads', 'Joining requests', UserPlus],
];
const MEMBER: Item[] = [['/subscriber/dashboard', 'My plan', Wallet], ['/subscriber/payments', 'Payments', BadgeCheck], ['/subscriber/requests', 'Request money', Wallet]];
const ACCOUNT: Item[] = [['/notifications', 'Notifications', Bell], ['/security', 'Security', Shield]];

export default function Shell() {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const unread = useQuery(noticesQuery).data?.unread;
  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearSession();
    navigate('/login');
  }
  const groups: [string, Item[]][] = [[user?.role === 'ADMIN' ? 'Manage' : 'Membership', user?.role === 'ADMIN' ? ADMIN : MEMBER], ['Account', ACCOUNT]];

  return (
    <div className="app">
      <aside className="side">
        <Logo />
        <nav aria-label="Main">
          {groups.map(([heading, items]) => (
            <div key={heading} className="group">
              <p>{heading}</p>
              {items.map(([to, label, Icon]) => (
                <NavLink key={to} to={to}>
                  <Icon size={17} aria-hidden /> {label}
                  {to === '/notifications' && !!unread && <span className="badge new">{unread}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="who">
          <span>{user?.name}</span>
          <button className="btn quiet small" onClick={signOut}><LogOut size={15} aria-hidden /> Sign out</button>
        </div>
      </aside>
      <main className="page"><Outlet /></main>
    </div>
  );
}
