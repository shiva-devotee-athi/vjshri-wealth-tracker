import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts so tests do not load the React Router plugin.
export default defineConfig({ test: { environment: 'node', include: ['tests/**/*.test.ts'] } });
