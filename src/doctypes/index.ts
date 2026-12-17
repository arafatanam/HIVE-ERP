// Every document type in the ERP.
import type { Doctype } from './types';
import { party, unitDt, materialCategory, item, pkg, accountDt, storeDt, department, designation, employee } from './masters';
import { lead, clientInvoice, collection, salesReturn } from './sales';
import { analysis, boq, costing } from './boq';
import { project, timeline, task } from './projects';
import { purchaseRequisition, comparativeStatement, purchaseOrder, poTopSheet, goodsReceipt, purchaseInvoice, supplierPayment, purchaseReturn } from './purchase';
import { storeRequisition, storeIssue, stockTransfer, stockCount, gatePass, stockRevaluation } from './inventory';
import { voucher, staffAdvance, expenseClaim, cheque, budget, lc, fixedAsset } from './accounts';
import { holiday, leaveType, leaveApplication, attendance, movement, conveyanceRoute, conveyanceClaim, employeeLoan, salaryAdjustment, payrollRun, separation } from './hr';

export const DOCTYPES: Doctype[] = [
  party, unitDt, materialCategory, item, pkg, accountDt, storeDt, department, designation, employee,
  lead, clientInvoice, collection, salesReturn,
  analysis, boq, costing,
  project, timeline, task,
  purchaseRequisition, comparativeStatement, purchaseOrder, poTopSheet, goodsReceipt, purchaseInvoice, supplierPayment, purchaseReturn,
  storeRequisition, storeIssue, stockTransfer, stockCount, gatePass, stockRevaluation,
  voucher, staffAdvance, expenseClaim, cheque, budget, lc, fixedAsset,
  holiday, leaveType, leaveApplication, attendance, movement, conveyanceRoute, conveyanceClaim, employeeLoan, salaryAdjustment, payrollRun, separation,
];

const BY_KEY = new Map(DOCTYPES.map(d => [d.key, d]));
export function getDoctype(key: string): Doctype {
  const d = BY_KEY.get(key);
  if (!d) throw new Error(`Unknown document type: ${key}`);
  return d;
}
export const hasDoctype = (key: string) => BY_KEY.has(key);
