import { index, layout, route, type RouteConfig } from '@react-router/dev/routes';

export default [
  index('routes/shared/join.tsx'),
  route('login', 'routes/shared/login.tsx'),
  route('activate', 'routes/shared/activate.tsx'),
  layout('components/shell.tsx', { id: 'admin' }, [
    route('admin/dashboard', 'routes/admin/dashboard.tsx'),
    route('admin/ledger', 'routes/admin/ledger.tsx'),
    route('admin/payments', 'routes/admin/payments.tsx'),
    route('admin/requests', 'routes/admin/requests.tsx'),
    route('admin/leads', 'routes/admin/leads.tsx'),
    route('admin/subscribers', 'routes/admin/subscribers.tsx'),
  ]),
  layout('components/shell.tsx', { id: 'member' }, [
    route('subscriber/dashboard', 'routes/subscriber/dashboard.tsx'),
    route('subscriber/payments', 'routes/subscriber/payments.tsx'),
    route('subscriber/requests', 'routes/subscriber/requests.tsx'),
  ]),
  layout('components/shell.tsx', { id: 'shared' }, [
    route('notifications', 'routes/shared/notifications.tsx'),
    route('security', 'routes/shared/security.tsx'),
  ]),
] satisfies RouteConfig;
