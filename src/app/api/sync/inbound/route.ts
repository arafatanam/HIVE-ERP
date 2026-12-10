// The accounting software posts its vouchers here (API key of a user with Accounts rights). Each id is booked once.
import { receive } from '@/lib/sync';
import { can } from '@/lib/auth';
import { apiAct, readJson, HttpError } from '@/lib/api';

export async function POST(req: Request) {
  return apiAct(req, async ({ q, me }) => {
    if (!can(me, 'accounts', 'create')) throw new HttpError(403, 'The key needs Accounts rights.');
    const body = await readJson(req);
    const list = Array.isArray(body) ? body : [body];
    if (list.length > 200) throw new HttpError(413, 'Send at most 200 vouchers at a time.');
    const out = [];
    for (const v of list) out.push({ id: v?.id, ...(await receive(q, v)) });
    return { results: out };
  });
}
