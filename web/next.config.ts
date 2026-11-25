import type { NextConfig } from 'next';
import { caregiverHref } from './lib/caregiver/routes';
import { alertsHref, monitorHref } from './lib/monitoring/routes';
import { breakFastHref, demoClockHref, screenPaths } from './lib/shell/routes';

const config: NextConfig = {
  rewrites() {
    return [...Object.values(screenPaths), demoClockHref('en'), breakFastHref('en')].map((path) => ({
      source: path || '/',
      destination: '/en' + path,
    })).concat([monitorHref('en'), alertsHref('en'), caregiverHref('en')].map((path) => ({ source: path, destination: '/en' + path })));
  },
};

export default config;
