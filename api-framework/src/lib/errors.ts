export class PlatformError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const unauthorized = (message = 'Invalid or expired credentials') =>
  new PlatformError(401, 'UNAUTHORIZED', message);
export const forbidden = () => new PlatformError(403, 'FORBIDDEN', 'You do not have access to this action');
export const notFound = (what: string) => new PlatformError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (message: string) => new PlatformError(409, 'CONFLICT', message);

/** Postgres unique violation, whether or not Drizzle wrapped it. */
export const isUniqueViolation = (err: unknown) => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
};
