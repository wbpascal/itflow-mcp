import type { ToolDefinition } from '../../tooling.js';
import { accountTools } from './accounts.js';
import { expenseTools } from './expenses.js';
import { invoiceTools } from './invoices.js';
import { paymentTools } from './payments.js';
import { productTools } from './products.js';
import { quoteTools } from './quotes.js';
import { recurringExpenseTools } from './recurring-expenses.js';
import { recurringInvoiceTools } from './recurring-invoices.js';
import { revenueTools } from './revenues.js';
import { taxTools } from './taxes.js';
import { transferTools } from './transfers.js';

export const billingModuleTools: readonly ToolDefinition[] = [
  ...invoiceTools,
  ...recurringInvoiceTools,
  ...quoteTools,
  ...paymentTools,
  ...productTools,
  ...taxTools,
  ...expenseTools,
  ...recurringExpenseTools,
  ...revenueTools,
  ...accountTools,
  ...transferTools,
];
