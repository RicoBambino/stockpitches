import type { MetadataRoute } from 'next';
import { SITE_NAME } from '@/lib/format';

/** Lets a reader keep the site on their home screen, where it opens like any other app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: 'Every stock pitch, scored.',
    id: '/',
    start_url: '/',
    display: 'standalone',
    background_color: '#f7f6f2',
    theme_color: '#f7f6f2',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Inbox', url: '/portfolio/inbox' },
      { name: 'Portfolio', url: '/portfolio' },
      { name: 'Screener', url: '/screener' },
    ],
  };
}
