import { APP_NAME, Mark } from './logo';

/** Full-screen loader for the first visit. */
export const Splash = () => (
  <div className="splash" role="status">
    <div className="splash-mark"><Mark /></div>
    <strong>{APP_NAME}</strong>
    <div className="bar" />
    <span className="muted">Getting your account ready</span>
  </div>
);

/** Placeholder shaped like a list, shown while data loads. */
export const Skeleton = ({ rows = 6 }: { rows?: number }) => (
  <div className="skeleton" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => <div key={i} />)}
  </div>
);
