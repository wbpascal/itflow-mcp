import type { ModuleName } from '../config.js';
import type { ToolDefinition } from '../tooling.js';
import { clientsModuleTools } from './clients/index.js';
import { docsModuleTools } from './docs/index.js';
import { supportModuleTools } from './support/index.js';

export const MODULE_TOOLS: Record<ModuleName, readonly ToolDefinition[]> = {
  clients: clientsModuleTools,
  support: supportModuleTools,
  docs: docsModuleTools,
  // Populated in Milestone 3 (#3)
  billing: [],
  contracts: [],
  ops: [],
};

export function getToolsForModules(modules: readonly ModuleName[]): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  for (const mod of modules) {
    tools.push(...MODULE_TOOLS[mod]);
  }
  return tools;
}
