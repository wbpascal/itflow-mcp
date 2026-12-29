import type { ToolDefinition } from '../../tooling.js';
import { ticketTools } from './tickets.js';
import { recurringTicketTools } from './recurring-tickets.js';
import { ticketReplyTools } from './ticket-replies.js';
import { ticketCcTools } from './ticket-ccs.js';
import { ticketTaskTools } from './tasks.js';
import { taskApprovalTools } from './task-approvals.js';
import { projectTools } from './projects.js';

export const supportModuleTools: ToolDefinition[] = [
  ...ticketTools,
  ...recurringTicketTools,
  ...ticketReplyTools,
  ...ticketCcTools,
  ...ticketTaskTools,
  ...taskApprovalTools,
  ...projectTools,
];
