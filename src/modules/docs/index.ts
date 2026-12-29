import type { ToolDefinition } from '../../tooling.js';
import { assetInterfaceTools } from './asset-interfaces.js';
import { assetNoteTools } from './asset-notes.js';
import { assetTools } from './assets.js';
import { certificateTools } from './certificates.js';
import { documentTools } from './documents.js';
import { domainTools } from './domains.js';
import { fileContentTools } from './file-content.js';
import { fileTools } from './files.js';
import { folderTools } from './folders.js';
import { kbArticleTools } from './kb-articles.js';
import { networkIpTools } from './network-ips.js';
import { networkTools } from './networks.js';
import { rackTools } from './racks.js';
import { serviceTools } from './services.js';
import { softwareKeyTools } from './software-keys.js';
import { softwareTools } from './software.js';

export const docsModuleTools: readonly ToolDefinition[] = [
  ...assetTools,
  ...assetNoteTools,
  ...assetInterfaceTools,
  ...softwareTools,
  ...softwareKeyTools,
  ...domainTools,
  ...certificateTools,
  ...networkTools,
  ...networkIpTools,
  ...rackTools,
  ...serviceTools,
  ...documentTools,
  ...fileTools,
  ...fileContentTools,
  ...folderTools,
  ...kbArticleTools,
];
