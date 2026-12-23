import type { MetadataRoute } from 'next';
import { appIcons } from '../lib/shell/icons';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Reflow',
    short_name: 'Reflow',
    description: 'A fasting-day medicine plan and pharmacist console.',
    start_url: '/',
    scope: '/',
    display: 'fullscreen',
    background_color: '#f5f9f8',
    theme_color: '#f5f9f8',
    icons: [
      { src: appIcons.small, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: appIcons.large, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: appIcons.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
