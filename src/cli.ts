#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CLI_HELP_TEXT, ConfigError, parseConfig } from './config.js';
import { createItflowServer, SERVER_VERSION } from './server.js';

async function main(): Promise<void> {
  let parsed;
  try {
    parsed = parseConfig(process.env, process.argv.slice(2));
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`Configuration error: ${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }

  if (parsed.kind === 'control') {
    if (parsed.action === 'help') {
      process.stderr.write(CLI_HELP_TEXT);
    } else {
      process.stderr.write(`${SERVER_VERSION}\n`);
    }
    return;
  }

  const { config } = parsed;
  const { server, registeredTools } = createItflowServer({ config });
  const transport = new StdioServerTransport();

  await server.connect(transport);

  const modules = [...(config.corePreset ? ['core'] : []), ...config.modules].join(',');
  process.stderr.write(
    `itflow-mcp v${SERVER_VERSION} ready on stdio (instance=${config.baseUrl}, modules=${modules}, tools=${registeredTools.length}, readOnly=${config.safety.readOnly}, externalActions=${config.safety.allowExternalActions}, destructive=${config.safety.allowDestructive})\n`,
  );
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`Fatal error: ${message}\n`);
  process.exit(1);
});
