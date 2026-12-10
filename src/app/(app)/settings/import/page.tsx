import { page } from '@/lib/server';
import { getDoctype } from '@/doctypes';
import { CSV_DOCTYPES } from '@/lib/csv-import';
import { PageHead } from '@/components/ui';
import { Imports } from '@/components/SettingsClient';

export const metadata = { title: 'Import' };

export default async function Import() {
  await page('settings');
  return <div className="page"><PageHead title="Import data" /><Imports csvTypes={CSV_DOCTYPES.map(k => ({ key: k, label: getDoctype(k).plural }))} /></div>;
}
