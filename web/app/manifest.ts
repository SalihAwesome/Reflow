import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Reflow',
    short_name: 'Reflow',
    description: 'A fasting-day medicine plan and pharmacist console.',
    start_url: '/',
    scope: '/',
    display: 'fullscreen',
    background_color: '#0f1d18',
    theme_color: '#0f1d18',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
