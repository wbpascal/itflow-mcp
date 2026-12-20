import type { ToolDefinition } from '../../tooling.js';
import { assetTools } from './assets.js';
import { certificateTools } from './certificates.js';
import { documentTools } from './documents.js';
import { domainTools } from './domains.js';
import { networkTools } from './networks.js';
import { serviceTools } from './services.js';
import { softwareTools } from './software.js';

export const docsModuleTools: readonly ToolDefinition[] = [
  ...assetTools,
  ...softwareTools,
  ...domainTools,
  ...certificateTools,
  ...networkTools,
  ...serviceTools,
  ...documentTools,
];
