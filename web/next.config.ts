import type { NextConfig } from 'next';
import { resolve } from 'node:path';
import { demoClockHref, screenPaths } from './lib/shell/routes';

const config: NextConfig = {
  outputFileTracingRoot: resolve(process.cwd(), '..'),
  outputFileTracingIncludes: {
    '/api/tags/**': [
      '../tools/tag-render/package.json', '../tools/tag-render/node_modules/@napi-rs/canvas*/**/*', './app/fonts/NotoSansArabic.woff2',
    ],
  },
  rewrites() {
    return [...Object.values(screenPaths), demoClockHref('en')].map((path) => ({
      source: path || '/',
      destination: '/en' + path,
    }));
  },
};

export default config;
