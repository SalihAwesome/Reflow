import type { NextConfig } from 'next';
import { publicPaths } from './lib/shell/routes';

const config: NextConfig = {
  rewrites() {
    return publicPaths.map((path) => ({ source: path || '/', destination: '/en' + path }));
  },
};

export default config;
