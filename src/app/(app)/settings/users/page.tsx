import { page } from '@/lib/server';
import { PageHead } from '@/components/ui';
import { Users } from '@/components/SettingsClient';

export const metadata = { title: 'Users' };

export default async function UsersPage() {
  const { q } = await page('settings');
  const users = await q.query(`SELECT u.id, u.username, u.full_name, u.email, u.roles, u.employee_id, u.own_projects_only, u.active, e.full_name AS emp_name FROM users u LEFT JOIN employee e ON e.id = u.employee_id ORDER BY u.active DESC, u.full_name`);
  const roles = (await q.query(`SELECT name FROM roles ORDER BY builtin DESC, name`)).map(r => r.name);
  const employees = await q.query(`SELECT id, no, full_name FROM employee WHERE status = 'Active' ORDER BY no`);
  return <div className="page"><PageHead title="Users" /><Users users={users} roles={roles} employees={employees} /></div>;
}
