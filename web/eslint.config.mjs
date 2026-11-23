import { fileURLToPath } from 'node:url';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

const webDir = fileURLToPath(new URL('.', import.meta.url));
const engine = './lib/engine';
const wallClockSyntax = [
  { selector: 'NewExpression[callee.name="Date"][arguments.length=0]', message: 'Read the shared clock from lib/clock.' },
  { selector: 'NewExpression[callee.property.name="Date"][arguments.length=0]', message: 'Read the shared clock from lib/clock.' },
  { selector: 'MemberExpression[object.property.name="Date"][property.name="now"]', message: 'Read the shared clock from lib/clock.' },
];

const eslintConfig = [
  { ignores: ['.next/**', 'generated/**', 'next-env.d.ts'] },
  ...nextVitals,
  ...nextTypeScript,
  {
    files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    ignores: ['lib/clock/**'],
    rules: {
      'no-restricted-properties': ['error',
        { object: 'Date', property: 'now', message: 'Read the shared clock from lib/clock.' },
      ],
      'no-restricted-syntax': ['error', ...wallClockSyntax],
    },
  },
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
        ...wallClockSyntax,
        { selector: 'ImportExpression', message: 'Use statically checked imports in the engine.' },
        { selector: 'CallExpression[callee.name="require"]', message: 'Use statically checked imports in the engine.' },
      ],
    },
  },
];

export default eslintConfig;
