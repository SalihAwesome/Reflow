import type { NextConfig } from 'next';
import { breakFastHref, demoClockHref, screenPaths } from './lib/shell/routes';

const config: NextConfig = {
  rewrites() {
    return [...Object.values(screenPaths), demoClockHref('en'), breakFastHref('en')].map((path) => ({
      source: path || '/',
      destination: '/en' + path,
    }));
  },
};

export default config;
