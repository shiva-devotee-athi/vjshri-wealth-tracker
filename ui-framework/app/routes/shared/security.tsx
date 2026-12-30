import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'react-toastify';
import { ErrorNote, Field } from '../../components/ui';
import { Skeleton } from '../../components/loader';
import { PasswordInput } from '../../components/password-input';
import { api, queryClient } from '../../lib/api';

type Setup = { secret: string; otpauthUrl: string };

export default function Security() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ email: string; status: string; mfaEnabled: boolean }>('/auth/me') });
  const [codes, setCodes] = useState<string[]>();
  const refetch = () => queryClient.invalidateQueries({ queryKey: ['me'] });
  const setup = useMutation({ mutationFn: (password: string) => api<Setup>('/auth/mfa/setup', 'POST', { password }) });
  const enable = useMutation({
    mutationFn: (code: string) => api<{ recoveryCodes: string[] }>('/auth/mfa/enable', 'POST', { code }),
    onSuccess: (r) => { setCodes(r.recoveryCodes); setup.reset(); refetch(); },
  });
  const disable = useMutation({
    mutationFn: (password: string) => api('/auth/mfa/disable', 'POST', { password }),
    onSuccess: () => { setCodes(undefined); toast.success('Authenticator turned off'); refetch(); },
  });
  const submit = (run: (value: string) => void) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(String(new FormData(e.currentTarget).get('value')).trim());
    e.currentTarget.reset();
  };

  return (
    <div className="prose">
      <h1>Security</h1>
      <ErrorNote error={me.error} />
      {codes && (
        <section className="card">
          <h2>Save your recovery codes</h2>
          <p>Each code works once if you lose your phone. They are not shown again.</p>
          <pre className="codes">{codes.join('\n')}</pre>
        </section>
      )}
      {me.isPending && <Skeleton rows={3} />}
      {me.data && (
        <section className="card">
          <h2>Authenticator app (optional)</h2>
          <p>{me.data.mfaEnabled ? 'On. Sign-in asks for your password and a code.' : 'Off. Your password is enough to sign in. Turn this on for extra protection.'}</p>
          {setup.data ? (
            <form key="code" onSubmit={submit(enable.mutate)}>
              <p>Add this setup key in your authenticator app, then enter the 6-digit code.</p>
              <p><code className="key">{setup.data.secret}</code></p>
              <p><a href={setup.data.otpauthUrl}>Open in authenticator app (on this phone)</a></p>
              <Field label="6-digit code"><input name="value" required inputMode="numeric" autoComplete="one-time-code" /></Field>
              <ErrorNote error={enable.error} />
              <button className="btn" disabled={enable.isPending}>Turn on</button>
            </form>
          ) : (
            <form key={String(me.data.mfaEnabled)} onSubmit={submit(me.data.mfaEnabled ? disable.mutate : setup.mutate)}>
              <Field label="Your password"><PasswordInput name="value" required autoComplete="current-password" /></Field>
              <ErrorNote error={me.data.mfaEnabled ? disable.error : setup.error} />
              <button className="btn" disabled={setup.isPending || disable.isPending}>{me.data.mfaEnabled ? 'Turn off' : 'Set up'}</button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
