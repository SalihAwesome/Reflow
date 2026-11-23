import type { NextConfig } from 'next';
import { demoClockHref, screenPaths } from './lib/shell/routes';

const config: NextConfig = {
  rewrites() {
    return [...Object.values(screenPaths), demoClockHref('en')].map((path) => ({
      source: path || '/',
      destination: '/en' + path,
    }));
  },
};

export default config;
