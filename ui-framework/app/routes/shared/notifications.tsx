import { useMutation, useQuery } from '@tanstack/react-query';
import { format, isToday, isYesterday } from 'date-fns';
import { AlertTriangle, Bell, CalendarClock, CheckCircle2, Shield, UserPlus, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { PAGE_SIZE, Pager } from '../../components/data-table';
import { ErrorNote } from '../../components/ui';
import { Skeleton } from '../../components/loader';
import { api, queryClient } from '../../lib/api';

export type Notices = {
  unread: number;
  items: { id: string; type: string; title: string; body: string; isRead: boolean; createdAt: string }[];
};
export const noticesQuery = { queryKey: ['notifications'], queryFn: () => api<Notices>('/notifications'), refetchInterval: 60_000 };

const ICONS: Record<string, LucideIcon> = {
  LATE_INTEREST: AlertTriangle, PAYMENT_DUE: CalendarClock, PAYMENT_RECORDED: CheckCircle2,
  LATE_REMOVED: CheckCircle2, JOIN_REQUEST: UserPlus, SECURITY: Shield, STATUS_CHANGED: Shield,
};
const dayLabel = (d: Date) => (isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : format(d, 'd MMMM yyyy'));

export default function Notifications() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(0);
  const notices = useQuery(noticesQuery);
  const mark = useMutation({
    mutationFn: (path: string) => api(`/notifications${path}`, 'PATCH'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const shown = notices.data?.items.filter((n) => !unreadOnly || !n.isRead) ?? [];
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1));
  const slice = shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const show = (value: boolean) => { setUnreadOnly(value); setPage(0); };

  return (
    <div className="prose">
      <div className="row">
        <h1>Notifications</h1>
        <button className="btn quiet" disabled={!notices.data?.unread} onClick={() => mark.mutate('/read-all')}>Mark all read</button>
      </div>
      <div className="filters">
        <button className={unreadOnly ? 'chip' : 'chip on'} onClick={() => show(false)}>All</button>
        <button className={unreadOnly ? 'chip on' : 'chip'} onClick={() => show(true)}>Unread ({notices.data?.unread ?? 0})</button>
      </div>
      <ErrorNote error={notices.error ?? mark.error} />
      {notices.isPending && <Skeleton rows={4} />}
      {notices.data && shown.length === 0 && <p className="empty">You’re all caught up.</p>}
      {slice.map((n, i) => {
        const Icon = ICONS[n.type] ?? Bell;
        const day = dayLabel(new Date(n.createdAt));
        return (
          <div key={n.id}>
            {(i === 0 || day !== dayLabel(new Date(slice[i - 1].createdAt))) && <h3 className="day">{day}</h3>}
            <article className={`notice ${n.isRead ? '' : 'unread'} ${n.type === 'LATE_INTEREST' ? 'alert' : ''}`}>
              <span className="icon"><Icon size={18} aria-hidden /></span>
              <div>
                <strong>{n.title}</strong>
                <p>{n.body}</p>
                <span className="muted">{format(new Date(n.createdAt), 'h:mm a')}</span>
              </div>
              {!n.isRead && <button className="btn quiet small" onClick={() => mark.mutate(`/${n.id}/read`)}>Mark read</button>}
            </article>
          </div>
        );
      })}
      {shown.length > PAGE_SIZE && <Pager page={current} total={shown.length} onPage={setPage} />}
    </div>
  );
}
