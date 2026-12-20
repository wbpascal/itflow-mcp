import type { ToolDefinition } from '../../tooling.js';
import { agentTools } from './agents.js';
import { calendarTools } from './calendar.js';
import { categoryTools } from './categories.js';
import { roleTools } from './roles.js';
import { tagTools } from './tags.js';
import { tripTools } from './trips.js';

export const opsModuleTools: readonly ToolDefinition[] = [
  ...calendarTools,
  ...tripTools,
  ...tagTools,
  ...categoryTools,
  ...roleTools,
  ...agentTools,
];
