import type { ToolDefinition } from '../../tooling.js';
import { clientTools } from './clients.js';
import { contactTools } from './contacts.js';
import { contactNoteTools } from './contact-notes.js';
import { portalInviteTools } from './portal-invites.js';
import { locationTools } from './locations.js';
import { vendorTools } from './vendors.js';
import { vendorContactTools } from './vendor-contacts.js';

export const clientsModuleTools: ToolDefinition[] = [
  ...clientTools,
  ...contactTools,
  ...contactNoteTools,
  ...portalInviteTools,
  ...locationTools,
  ...vendorTools,
  ...vendorContactTools,
];
