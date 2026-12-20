import type { MetadataRoute } from 'next';

// Lets phones add HIVE ERP to the home screen and open it full screen, like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'HIVE ERP', short_name: 'HIVE', description: 'HIVE Interiors: check in, approvals, projects and more.',
    start_url: '/', scope: '/', display: 'standalone', background_color: '#16100C', theme_color: '#FAF6F1',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
