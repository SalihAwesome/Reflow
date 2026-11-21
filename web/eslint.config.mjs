import { fileURLToPath } from 'node:url';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

const webDir = fileURLToPath(new URL('.', import.meta.url));
const engine = './lib/engine';

const eslintConfig = [
  { ignores: ['.next/**', 'generated/**', 'next-env.d.ts'] },
  ...nextVitals,
  ...nextTypeScript,
  {
    files: ['lib/engine/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    rules: {
      'import/no-restricted-paths': ['error', {
        basePath: webDir,
        zones: [
          { target: engine, from: './lib/ai', message: 'The engine cannot import AI code.' },
          {
            target: engine,
            from: './node_modules',
            except: ['./zod'],
            message: 'Only approved pure dependencies can be imported in the engine.',
          },
        ],
      }],
      'no-restricted-imports': ['error', {
        patterns: [
          { regex: '(?:^|/)ai(?:/|$)', message: 'The engine cannot import AI code.' },
          {
            regex: '^(?!\\.\\.?/|@/|zod$).+',
            message: 'Only approved pure dependencies can be imported in the engine.',
          },
        ],
      }],
      'no-restricted-globals': ['error', {
        globals: ['fetch', 'XMLHttpRequest', 'WebSocket'],
        checkGlobalObject: true,
      }],
      'no-restricted-syntax': ['error',
        { selector: 'ImportExpression', message: 'Use statically checked imports in the engine.' },
        { selector: 'CallExpression[callee.name="require"]', message: 'Use statically checked imports in the engine.' },
      ],
    },
  },
];

export default eslintConfig;
