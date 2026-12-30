import { Link } from 'react-router';

export const APP_NAME = 'VJshri WEALTH & MEMBERSHIP';

/** Official mark: public/logo.svg. */
export const Mark = () => <img className="mark" src="/logo.svg" alt="" width="40" height="40" />;

export const Logo = () => (
  <Link to="/" className="logo" aria-label={APP_NAME}>
    <Mark />
    <span><strong>VJshri</strong><small>WEALTH &amp; MEMBERSHIP</small></span>
  </Link>
);
