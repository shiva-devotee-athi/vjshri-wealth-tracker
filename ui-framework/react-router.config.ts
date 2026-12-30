import type { Config } from '@react-router/dev/config';

// The public home page is rendered to HTML at build time so search engines can read it.
export default { ssr: false, prerender: ['/'] } satisfies Config;
