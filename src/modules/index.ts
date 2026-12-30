import type { ModuleName } from '../config.js';
import type { ToolDefinition } from '../tooling.js';
import { billingModuleTools } from './billing/index.js';
import { clientsModuleTools } from './clients/index.js';
import { contractsModuleTools } from './contracts/index.js';
import { CORE_PRESET_TOOL_NAMES } from './core-preset.js';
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

export { CORE_PRESET_TOOL_NAMES };

const corePresetTools: readonly ToolDefinition[] = Object.values(MODULE_TOOLS)
  .flat()
  .filter((tool) => CORE_PRESET_TOOL_NAMES.includes(tool.name));

/** The tools of the Modules, plus those of the Core Preset if asked for, each only once. */
export function getToolsForModules(
  modules: readonly ModuleName[],
  corePreset = false,
): ToolDefinition[] {
  const tools = new Set(modules.flatMap((name) => MODULE_TOOLS[name]));
  if (corePreset) {
    for (const tool of corePresetTools) tools.add(tool);
  }
  return [...tools];
}
