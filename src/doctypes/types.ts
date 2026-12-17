// A doctype describes one kind of document: its table, fields, child tables and behaviour.
// Lists, forms, saving, numbering, approvals, audit and printing are all driven from it.
import type { Q, Row } from '@/db';

export type FieldType =
  | 'data' | 'text' | 'int' | 'float' | 'currency' | 'percent' | 'date' | 'datetime'
  | 'select' | 'link' | 'check' | 'json' | 'email' | 'phone';

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  options?: string[];          // select
  link?: string;               // link: target doctype key
  linkFilter?: string;         // link: extra SQL condition on the target (trusted, from code)
  fetch?: Record<string, string>; // link: { thisField: targetColumn } copied when the link is picked
  required?: boolean;
  inList?: boolean;            // show as a list column
  filter?: boolean;            // offer as a list filter
  readOnly?: boolean;          // never typed by a user (computed or set by code)
  hidden?: boolean;
  default?: unknown;           // value, or 'today' / 'me' for dates and users
  calc?: string;               // child or parent formula over the same row, e.g. "qty * rate"
  sum?: string;                // parent field = sum of a child column, e.g. "items.amount"
  section?: string;            // form section heading (starts a new section)
  help?: string;
  wide?: boolean;              // span the full form width
  unique?: boolean;
}

export interface ChildDef {
  name: string;                // key in the document, e.g. "items"
  label: string;
  table: string;
  fields: FieldDef[];
  readOnly?: boolean;          // rows written by code only
}

export type ModuleKey =
  | 'sales' | 'boq' | 'bill' | 'projects' | 'purchase' | 'inventory'
  | 'accounts' | 'hr' | 'approvals' | 'settings';

export interface Ctx {
  q: Q;                        // inside the save/approve transaction
  user: { id: number; full_name: string; roles: string[]; admin?: boolean };
}

export interface DocAction {
  key: string;
  label: string;
  primary?: boolean;
  danger?: boolean;
  confirm?: string;
  input?: { label: string; required?: boolean; options?: string[]; type?: 'text' | 'date' | 'number' };
  show: (doc: Row, user: Ctx['user']) => boolean;
  run: (ctx: Ctx, doc: Row, input?: string) => Promise<string | void>; // may return a link to open next
}

export interface Doctype {
  key: string;
  table: string;
  label: string;
  plural: string;
  module: ModuleKey;
  prefix?: string;             // numbering: PREFIX-YYYY-0001; no prefix = masters named by title
  prefixFor?: (doc: Row) => string; // when the prefix depends on the document (voucher types)
  defaultStatus?: string;
  showNo?: boolean;            // masters whose code lives in `no` (items, accounts, analyses)
  editor?: string;             // custom editor page, e.g. '/boq/' (+ id)
  titleField: string;
  fields: FieldDef[];
  children?: ChildDef[];
  approval?: boolean;          // goes through the approval engine
  /** Steps that depend on the document (e.g. a leave cover), signed before the standard chain. */
  approvalSteps?: (ctx: Ctx, doc: Row) => Promise<import('@/lib/approvals').Step[]>;
  amountField?: string;        // for approval amount limits
  projectField?: string;       // for "own projects only" and project filters
  statuses?: string[];         // offered as a list filter
  editableStatuses?: string[]; // statuses in which the form can be edited (default Draft, Rejected)
  order?: string;              // list ORDER BY (trusted)
  single?: boolean;
  indexes?: string[];          // extra DDL (trusted), e.g. composite unique indexes
  noCreate?: boolean;          // created only by code (e.g. top sheets)
  validate?: (ctx: Ctx, doc: Row, old: Row | null) => Promise<void> | void;
  afterSave?: (ctx: Ctx, doc: Row, old: Row | null) => Promise<void> | void;
  onApproved?: (ctx: Ctx, doc: Row) => Promise<void> | void;
  onRejected?: (ctx: Ctx, doc: Row) => Promise<void> | void;
  actions?: DocAction[];
  printTitle?: string;
}

export class UserError extends Error {}
