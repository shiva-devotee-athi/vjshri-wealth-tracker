import { z } from 'zod';

/** Rule for new passwords. Keep in step with ui-framework/app/components/password-input.tsx. */
export const newPassword = z.string()
  .min(8, 'Use at least 8 characters').max(128)
  .regex(/^\S*$/, 'Spaces are not allowed')
  .regex(/[A-Z]/, 'Add an uppercase letter')
  .regex(/[a-z]/, 'Add a lowercase letter')
  .regex(/\d/, 'Add a number')
  .regex(/[^A-Za-z0-9\s]/, 'Add a special character');
