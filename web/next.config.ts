import type { NextConfig } from 'next';
import { breakFastHref, demoClockHref, screenPaths } from './lib/shell/routes';
import { alertsHref, monitorHref } from './lib/monitoring/routes';

const config: NextConfig = {
  rewrites() {
    return [...Object.values(screenPaths), demoClockHref('en'), breakFastHref('en')].map((path) => ({
      source: path || '/',
      destination: '/en' + path,
    })).concat([monitorHref('en'), alertsHref('en')].map((path) => ({ source: path, destination: '/en' + path })));
  },
};

export default config;
