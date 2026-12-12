import { defineConfig } from 'vitest/config';

process.env.TZ = 'America/Toronto';

export default defineConfig({
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
