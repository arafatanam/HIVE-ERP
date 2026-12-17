import { notFound, redirect } from 'next/navigation';
import { getDoctype, hasDoctype } from '@/doctypes';
import { loadDoc, linkOptions, linkLabels, actionsFor, assertCanSee, publicMeta, titleOf } from '@/lib/docs';
import { canEditInApproval, namedApprover } from '@/lib/approvals';
import { UserError } from '@/doctypes/types';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import { PageHead, Status } from '@/components/ui';
import { lowerLabel } from '@/lib/util';
import DocForm from '@/components/DocForm';
import SidePanel from '@/components/SidePanel';

export default async function DocPage({ params, searchParams }: { params: Promise<{ dt: string; id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { dt: key, id: rawId } = await params;
  if (!hasDoctype(key)) notFound();
  const dt = getDoctype(key);
  const { q, me, user, viewer: v0 } = await page();
  // Someone named on its approval (e.g. a leave cover) may open this one document to sign it.
  const named = !can(me, dt.module, 'view') && /^\d+$/.test(rawId) && (await namedApprover(q, key, Number(rawId), me.id));
  if (!can(me, dt.module, 'view') && !named) throw new UserError(`You don't have access to this page.`);
  const viewer = named ? { ...v0, own_projects_only: false } : v0;
  const isNew = rawId === 'new';
  const id = isNew ? null : Number(rawId);
  if (!isNew && !Number.isInteger(id)) notFound();
  if (id && dt.editor) redirect(`${dt.editor}${id}`);

  const doc = id ? await loadDoc(q, dt, id) : null;
  if (id && !doc) notFound();
  if (doc) await assertCanSee(q, dt, doc, viewer);
  if (isNew && (dt.noCreate || !can(me, dt.module, 'create'))) redirect(`/d/${key}`);

  // Values passed in the address (e.g. /d/task/new?project=3) start a new document.
  const sp = await searchParams;
  const prefill = Object.fromEntries(dt.fields.filter(f => sp[f.name] !== undefined).map(f => [f.name, f.type === 'link' || f.type === 'int' ? Number(sp[f.name]) : sp[f.name]]));

  const canEdit = can(me, dt.module, 'edit');
  const statusEditable = doc && !doc.locked && (dt.editableStatuses ?? ['Draft', 'Rejected']).includes(doc.status);
  const approvalEdit = !!doc && !statusEditable && (await canEditInApproval(q, dt, doc, user));
  const editable = isNew || (canEdit && !!statusEditable) || approvalEdit;
  const [options, labels, actions] = await Promise.all([
    linkOptions(q, dt),
    doc ? linkLabels(q, dt, doc) : Promise.resolve({}),
    doc ? actionsFor(q, dt, doc, user, canEdit) : Promise.resolve([]),
  ]);
  const canDelete = !!doc && can(me, dt.module, 'delete') && !doc.locked && (!!statusEditable || doc.status === dt.defaultStatus);

  return (
    <div className="page">
      <PageHead crumbs={[{ href: `/d/${key}`, label: dt.plural }]}
        title={<>{doc ? titleOf(dt, doc) : `New ${lowerLabel(dt.label)}`} {doc && <Status s={doc.status} />}</>} />
      <div className={doc ? 'layout2' : ''}>
        <div>
          <DocForm key={doc ? `${doc.updated_at}${doc.status}` : 'new'} meta={publicMeta(dt)} doc={doc} prefill={prefill} options={options} labels={labels} editable={editable}
            approvalEdit={approvalEdit} actions={actions} canDelete={canDelete} me={me.id} />
        </div>
        {doc && <SidePanel q={q} dt={key} id={doc.id} approval={dt.approval} />}
      </div>
    </div>
  );
}
