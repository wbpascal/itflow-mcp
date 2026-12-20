import type { ToolDefinition } from '../../tooling.js';
import { clientTools } from './clients.js';
import { contactTools } from './contacts.js';
import { locationTools } from './locations.js';
import { vendorTools } from './vendors.js';

export const clientsModuleTools: ToolDefinition[] = [
  ...clientTools,
  ...contactTools,
  ...locationTools,
  ...vendorTools,
];
