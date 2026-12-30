import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { AuthCard, ErrorNote, Field } from '../../components/ui';
import { PasswordInput } from '../../components/password-input';
import { api, homeFor, setSession, type Session } from '../../lib/api';

type Ticket = { ticket: string; mfa: 'REQUIRED' };
const read = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};

export default function Login() {
  const navigate = useNavigate();
  const [recovery, setRecovery] = useState(false);
  const enter = (s: Session) => {
    setSession(s);
    navigate(homeFor(s.user.role));
  };
  const password = useMutation({
    mutationFn: (v: Record<string, string>) => api<Ticket | Session>('/auth/login', 'POST', v),
    onSuccess: (r) => { if ('accessToken' in r) enter(r); },
  });
  const step = password.data && 'ticket' in password.data ? password.data : undefined;
  const verify = useMutation({
    mutationFn: (value: string) =>
      api<Session>('/auth/mfa/verify', 'POST', { ticket: step!.ticket, [recovery ? 'recoveryCode' : 'code']: value.trim() }),
    onSuccess: enter,
  });
  const restart = () => { password.reset(); verify.reset(); setRecovery(false); };

  if (step) {
    return (
      <AuthCard title="Enter your code">
        <form key={String(recovery)} onSubmit={(e) => verify.mutate(read(e).value)}>
          <Field label={recovery ? 'Recovery code' : '6-digit code'}>
            <input name="value" required autoFocus autoComplete="one-time-code" inputMode={recovery ? 'text' : 'numeric'} />
          </Field>
          <ErrorNote error={verify.error} />
          <button className="btn" disabled={verify.isPending}>Verify and sign in</button>
        </form>
        <button className="link" onClick={() => setRecovery(!recovery)}>
          {recovery ? 'Use authenticator code' : 'Use a recovery code'}
        </button>
        <button className="link" onClick={restart}>Start again</button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Sign in">
      <form onSubmit={(e) => password.mutate(read(e))}>
        <Field label="Email"><input name="email" type="email" required autoComplete="username" /></Field>
        <Field label="Password"><PasswordInput name="password" required autoComplete="current-password" /></Field>
        <ErrorNote error={password.error} />
        <button className="btn" disabled={password.isPending}>Sign in</button>
      </form>
      <p>Not a member yet? <Link to="/">Send a joining request</Link></p>
    </AuthCard>
  );
}
