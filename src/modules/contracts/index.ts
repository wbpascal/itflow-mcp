import type { ToolDefinition } from '../../tooling.js';
import { contractHourTools } from './contract-hours.js';
import { contractTools } from './contracts.js';

export const contractsModuleTools: readonly ToolDefinition[] = [
  ...contractTools,
  ...contractHourTools,
];
