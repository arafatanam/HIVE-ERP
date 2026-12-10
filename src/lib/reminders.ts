// Daily reminders: late tasks (to the assignee and their manager), overdue lead follow-ups and late designs.
// Runs at most once an hour, from page loads; dedupe keys stop the same reminder twice in a day.
import type { Q } from '@/db';
import { getSetting, setSetting, notify } from './core';
import { today } from './util';

export async function runReminders(q: Q) {
  const last = await getSetting<{ at: number }>(q, 'reminders_ran', { at: 0 });
  if (Date.now() - last.at < 3600_000) return;
  await setSetting(q, 'reminders_ran', { at: Date.now() });
  const t = today();
  const tasks = await q.query(
    `SELECT t.id, t.title, t.due_date, t.assignee, mu.id AS manager_user FROM task t
     LEFT JOIN employee e ON e."user" = t.assignee LEFT JOIN employee m ON m.id = e.manager LEFT JOIN users mu ON mu.id = m."user"
     WHERE t.status <> 'Done' AND t.due_date < $1`, [t]);
  for (const x of tasks) {
    await notify(q, [x.assignee], `Late task: ${x.title}`, `/d/task/${x.id}`, `It was due ${x.due_date}.`, `task-late-${x.id}-${t}`);
    if (x.manager_user) await notify(q, [x.manager_user], `Your team’s task is late: ${x.title}`, `/d/task/${x.id}`, `It was due ${x.due_date}.`, `task-late-mgr-${x.id}-${t}`);
  }
  for (const l of await q.query(`SELECT id, client_name, concern_person, next_action FROM lead WHERE status NOT IN ('Win','Loss') AND next_action_date <= $1 AND concern_person IS NOT NULL`, [t])) {
    await notify(q, [l.concern_person], `Follow up: ${l.client_name}`, `/d/lead/${l.id}`, l.next_action ?? undefined, `lead-due-${l.id}-${t}`);
  }
  for (const l of await q.query(`SELECT id, client_name, designer FROM lead WHERE status = 'Design' AND design_due < $1 AND designer IS NOT NULL AND design_submitted IS NULL`, [t])) {
    await notify(q, [l.designer], `Design is late: ${l.client_name}`, `/d/lead/${l.id}`, undefined, `design-late-${l.id}-${t}`);
  }
}
