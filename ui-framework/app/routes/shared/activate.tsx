import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { AuthCard, ErrorNote, Field } from '../../components/ui';
import { newPassword, PasswordInput } from '../../components/password-input';
import { api } from '../../lib/api';

const schema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export default function Activate() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const activate = useMutation({ mutationFn: (password: string) => api('/auth/activate', 'POST', { token, password }) });

  return (
    <AuthCard title="Activate your account">
      {!token ? (
        <p className="error">This link is incomplete. Open the link in your invite email again.</p>
      ) : activate.isSuccess ? (
        <p>Your password is set. <Link to="/login">Sign in</Link></p>
      ) : (
        <form onSubmit={handleSubmit((v) => activate.mutate(v.password))} noValidate>
          <Field label="New password" error={errors.password?.message}>
            <PasswordInput autoComplete="new-password" {...register('password')} />
          </Field>
          <Field label="Repeat password" error={errors.confirm?.message}>
            <PasswordInput autoComplete="new-password" {...register('confirm')} />
          </Field>
          <ErrorNote error={activate.error} />
          <button className="btn" disabled={activate.isPending}>Set password</button>
        </form>
      )}
    </AuthCard>
  );
}
