#!/usr/bin/env node
// Stands in for `claude --print`: plays the turns in FAKE_CLAUDE_TURNS against the real MCP server.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const flag = (name) => process.argv[process.argv.indexOf(name) + 1];
const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const script = JSON.parse(process.env.FAKE_CLAUDE_TURNS);
const prompt = readFileSync(0, 'utf8');
if (!prompt) throw new Error('No prompt on stdin');

if (script.leaveFile) {
  const folder = `${process.env.CLAUDE_CONFIG_DIR}/projects/${process.cwd().replace(/[^a-zA-Z0-9]/g, '-')}`;
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/result.txt`, 'long');
}

const mcp = new Client({ name: 'fake-claude', version: '1' });
const { url } = JSON.parse(flag('--mcp-config')).mcpServers.itflow;
await mcp.connect(new StreamableHTTPClientTransport(new URL(url)));
const { tools } = await mcp.listTools();

emit({
  type: 'system',
  subtype: 'init',
  tools: [flag('--tools'), ...tools.map((t) => `mcp__itflow__${t.name}`)].filter(Boolean),
  mcp_servers: [{ name: 'itflow', status: 'connected' }],
  apiKeySource: process.env.ANTHROPIC_API_KEY ? 'ANTHROPIC_API_KEY' : 'none',
  ...script.init,
});

for (const [turn, blocks] of (script.turns ?? []).entries()) {
  // As in Claude Code: one event per block, all with the ID of their message.
  for (const block of blocks) {
    const message = { id: `msg_${turn}`, model: flag('--model'), role: 'assistant', content: [block] };
    emit({ type: 'assistant', message });
  }
  for (const { type, id, name, input } of blocks) {
    if (type !== 'tool_use') continue;
    const known = tools.some((t) => `mcp__itflow__${t.name}` === name);
    const result = known
      ? await mcp.callTool({ name: name.replace('mcp__itflow__', ''), arguments: input })
      : { content: 'No such tool available', isError: name !== 'ToolSearch' };
    const content = [
      { type: 'tool_result', tool_use_id: id, content: result.content, is_error: result.isError },
    ];
    emit({ type: 'user', message: { role: 'user', content } });
  }
}
for (const event of script.end ?? []) emit(event);
await mcp.close();
