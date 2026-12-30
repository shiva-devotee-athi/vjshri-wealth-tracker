import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { z } from 'zod';

/** Same rule as api-framework/src/modules/auth/routes.ts. */
export const newPassword = z.string()
  .min(8, 'Use at least 8 characters').max(128)
  .regex(/^\S*$/, 'Spaces are not allowed')
  .regex(/[A-Z]/, 'Add an uppercase letter')
  .regex(/[a-z]/, 'Add a lowercase letter')
  .regex(/\d/, 'Add a number')
  .regex(/[^A-Za-z0-9\s]/, 'Add a special character');

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="password">
      <input {...props} type={shown ? 'text' : 'password'} />
      <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}>
        {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </span>
  );
}
