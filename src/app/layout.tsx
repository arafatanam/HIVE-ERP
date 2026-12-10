import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = { title: { default: 'HIVE ERP', template: '%s · HIVE ERP' }, icons: { icon: '/favicon.svg' } };
export const viewport: Viewport = { themeColor: '#FAF6F1', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
