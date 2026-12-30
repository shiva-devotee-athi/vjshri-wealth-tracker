import { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

export type User = { id: string; name: string; role: 'ADMIN' | 'SUBSCRIBER' };
export type Session = { accessToken: string; user: User; recoveryCodes?: string[] };

// Memory only: nothing is written to localStorage or sessionStorage.
export const useAuth = create<{ token?: string; user?: User }>(() => ({}));
export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

export const homeFor = (role: User['role']) => (role === 'ADMIN' ? '/admin/dashboard' : '/subscriber/dashboard');
export const setSession = (s: Session) => useAuth.setState({ token: s.accessToken, user: s.user });
export const clearSession = () => {
  useAuth.setState({}, true);
  queryClient.clear();
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let pending: Promise<boolean> | undefined;

/** One refresh at a time, across tabs too: replaying a rotated token ends the session. */
export function refresh() {
  const run = async () => {
    const res = await fetch('/api/auth/refresh', { method: 'POST' });
    if (res.ok) setSession(await res.json());
    return res.ok;
  };
  pending ??= (navigator.locks ? navigator.locks.request('refresh', run) : run())
    .catch(() => false)
    .finally(() => (pending = undefined));
  return pending;
}

/** Protected files need the access token, so a plain link will not work. */
export async function downloadFile(path: string, name: string) {
  const get = () => fetch(`/api${path}`, { headers: { authorization: `Bearer ${useAuth.getState().token}` } });
  let res = await get();
  if (res.status === 401 && (await refresh())) res = await get();
  if (!res.ok) throw new ApiError(res.status, 'The file could not be downloaded');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await res.blob());
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export async function api<T>(path: string, method = 'GET', body?: unknown, retry = true): Promise<T> {
  const { token } = useAuth.getState();
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && !(body instanceof FormData) && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
  });
  if (res.status === 401 && token && retry) {
    if (await refresh()) return api<T>(path, method, body, false);
    clearSession();
    location.assign('/login');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const field = data?.details?.[0];
    let message = data?.message ?? 'Cannot reach the server. Try again';
    if (field) message += ` (${field.field}: ${field.message})`;
    if (res.status >= 500 && data?.requestId) message += `. Reference ${data.requestId}`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}
