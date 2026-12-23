import type { NextConfig } from 'next';
import { appIcons } from './lib/shell/icons';
import { publicPaths } from './lib/shell/routes';

const config: NextConfig = {
  // Browsers ask for these addresses on their own. The answer is temporary, because a new icon has a new address.
  redirects() {
    return ['/favicon.ico', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png']
      .map((source) => ({ source, destination: appIcons.small, permanent: false }));
  },
  rewrites() {
    return publicPaths.map((path) => ({ source: path || '/', destination: '/en' + path }));
  },
};

export default config;
