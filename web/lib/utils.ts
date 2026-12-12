import clsx, { type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const merge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: ['tap'],
      radius: ['control', 'panel', 'pill'],
      text: ['caption', 'ui', 'body', 'section', 'title', 'countdown', 'display', 'wordmark'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
