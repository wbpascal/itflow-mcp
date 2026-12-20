import type { ModuleName } from '../config.js';
import type { ToolDefinition } from '../tooling.js';
import { billingModuleTools } from './billing/index.js';
import { clientsModuleTools } from './clients/index.js';
import { contractsModuleTools } from './contracts/index.js';
import { docsModuleTools } from './docs/index.js';
import { opsModuleTools } from './ops/index.js';
import { supportModuleTools } from './support/index.js';

export const MODULE_TOOLS: Record<ModuleName, readonly ToolDefinition[]> = {
  clients: clientsModuleTools,
  support: supportModuleTools,
  docs: docsModuleTools,
  billing: billingModuleTools,
  contracts: contractsModuleTools,
  ops: opsModuleTools,
};

export function getToolsForModules(modules: readonly ModuleName[]): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  for (const mod of modules) {
    tools.push(...MODULE_TOOLS[mod]);
  }
  return tools;
}
