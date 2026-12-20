import type { ToolDefinition } from '../../tooling.js';
import { ticketTools } from './tickets.js';
import { ticketReplyTools } from './ticket-replies.js';
import { ticketCcTools } from './ticket-ccs.js';
import { projectTools } from './projects.js';

export const supportModuleTools: ToolDefinition[] = [
  ...ticketTools,
  ...ticketReplyTools,
  ...ticketCcTools,
  ...projectTools,
];
