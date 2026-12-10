import { page } from '@/lib/server';
import { MODULES, ACTIONS } from '@/lib/auth';
import { PageHead } from '@/components/ui';
import { RolesMatrix } from '@/components/SettingsClient';

export const metadata = { title: 'Roles' };

export default async function Roles() {
  const { q } = await page('settings');
  const roles = await q.query(`SELECT name, description, perms FROM roles ORDER BY builtin DESC, name`);
  return <div className="page"><PageHead title="Roles and permissions" /><RolesMatrix roles={roles} modules={MODULES} actions={ACTIONS} /></div>;
}
