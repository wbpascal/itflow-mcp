export const MODULE_NAMES = [
  'clients',
  'support',
  'docs',
  'billing',
  'contracts',
  'ops',
] as const;

export type ModuleName = (typeof MODULE_NAMES)[number];

export const DEFAULT_MODULES: readonly ModuleName[] = [
  'clients',
  'support',
  'docs',
];

export const DEFAULT_TIMEOUT_MS = 30_000;

export const DEFAULT_FILE_READ_EXTENSIONS: readonly string[] = [
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'pdf',
];

export interface SafetyPolicy {
  readOnly: boolean;
  allowExternalActions: boolean;
  allowDestructive: boolean;
}

export interface ItflowConfig {
  baseUrl: string;
  apiKey: string;
  modules: ModuleName[];
  /** Whether the Core Preset is registered, on top of any Modules. */
  corePreset: boolean;
  safety: SafetyPolicy;
  timeoutMs: number;
  /** Lowercase extensions of Files whose content may be read; empty turns reading off. */
  fileReadExtensions: string[];
}

export type CliControlAction = 'help' | 'version';

export type ParseCliResult =
  | { kind: 'control'; action: CliControlAction }
  | { kind: 'config'; config: ItflowConfig };

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

interface CliOverrides {
  url?: string;
  modules?: string;
  readOnly?: boolean;
  allowExternalActions?: boolean;
  allowDestructive?: boolean;
  timeoutMs?: string;
  fileReadExtensions?: string;
  control?: CliControlAction;
}

function parseCliArgs(argv: readonly string[]): CliOverrides {
  const overrides: CliOverrides = {};

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;

    if (arg === '--help' || arg === '-h') {
      overrides.control = 'help';
      return overrides;
    }
    if (arg === '--version' || arg === '-v') {
      overrides.control = 'version';
      return overrides;
    }

    if (arg === '--read-only') {
      overrides.readOnly = true;
      continue;
    }
    if (arg === '--no-read-only') {
      overrides.readOnly = false;
      continue;
    }
    if (arg === '--allow-external-actions') {
      overrides.allowExternalActions = true;
      continue;
    }
    if (arg === '--no-allow-external-actions') {
      overrides.allowExternalActions = false;
      continue;
    }
    if (arg === '--allow-destructive') {
      overrides.allowDestructive = true;
      continue;
    }
    if (arg === '--no-allow-destructive') {
      overrides.allowDestructive = false;
      continue;
    }

    const [flag, inlineValue] = splitFlagValue(arg);
    const readValue = (): string => {
      if (inlineValue !== undefined) {
        return inlineValue;
      }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) {
        throw new ConfigError(`Flag ${flag} requires a value.`);
      }
      i += 1;
      return next;
    };

    if (flag === '--url') {
      overrides.url = readValue();
      continue;
    }
    if (flag === '--modules') {
      overrides.modules = readValue();
      continue;
    }
    if (flag === '--timeout-ms') {
      overrides.timeoutMs = readValue();
      continue;
    }
    if (flag === '--file-read-extensions') {
      overrides.fileReadExtensions = readValue();
      continue;
    }

    throw new ConfigError(
      `Unknown CLI flag "${arg}". Run with --help to see supported options.`,
    );
  }

  return overrides;
}

function splitFlagValue(arg: string): [string, string | undefined] {
  const eqIndex = arg.indexOf('=');
  if (eqIndex === -1) {
    return [arg, undefined];
  }
  return [arg.slice(0, eqIndex), arg.slice(eqIndex + 1)];
}

function parseBooleanEnv(
  name: string,
  raw: string | undefined,
  fallback: boolean,
): boolean {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false;
  }
  throw new ConfigError(
    `Invalid boolean value for ${name}: "${raw}". Use true/false or 1/0.`,
  );
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed === '') {
    throw new ConfigError(
      'Missing ITFLOW_URL. Set ITFLOW_URL (or pass --url) to your self-hosted ITFlow Instance URL (e.g. https://itflow.hyperneon.io).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ConfigError(
      `Invalid ITFLOW_URL "${trimmed}". Must be a valid http:// or https:// URL.`,
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigError(
      `Invalid ITFLOW_URL protocol "${parsed.protocol}". Use https:// (or http:// for local development).`,
    );
  }

  parsed.search = '';
  parsed.hash = '';

  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (pathname.endsWith('/api/v1')) {
    pathname = pathname.slice(0, -'/api/v1'.length);
  }

  return `${parsed.origin}${pathname}`;
}

export function parseModules(
  raw: string | undefined,
): Pick<ItflowConfig, 'modules' | 'corePreset'> {
  const tokens = (raw ?? '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);

  if (tokens.length === 0) {
    return { modules: [...DEFAULT_MODULES], corePreset: false };
  }

  const corePreset = tokens.includes('core');
  const modules: ModuleName[] = [];
  const validSet = new Set<string>(MODULE_NAMES);

  for (const token of tokens) {
    if (token === 'all') {
      return { modules: [...MODULE_NAMES], corePreset };
    }
    if (token === 'core') {
      continue;
    }
    if (!validSet.has(token)) {
      throw new ConfigError(
        `Unknown module "${token}" in ITFLOW_MODULES. Valid values: ${MODULE_NAMES.join(', ')}, core, all.`,
      );
    }
    const mod = token as ModuleName;
    if (!modules.includes(mod)) {
      modules.push(mod);
    }
  }

  return { modules, corePreset };
}

function parseTimeoutMs(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_TIMEOUT_MS;
  }
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value <= 0) {
    throw new ConfigError(
      `Invalid ITFLOW_TIMEOUT_MS "${raw}". Must be a positive integer in milliseconds.`,
    );
  }
  return value;
}

export function parseFileReadExtensions(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === '') {
    return [...DEFAULT_FILE_READ_EXTENSIONS];
  }

  const extensions = new Set<string>();
  for (const part of raw.split(',')) {
    const extension = part.trim().toLowerCase().replace(/^\./, '');
    if (!/^[a-z0-9]+$/.test(extension)) {
      throw new ConfigError(
        `Invalid ITFLOW_FILE_READ_EXTENSIONS "${raw}": "${part.trim()}" is not a file extension. Use a comma-separated list such as "txt,md,cfg", or "none" to turn reading off.`,
      );
    }
    extensions.add(extension);
  }

  if (extensions.has('none')) {
    if (extensions.size > 1) {
      throw new ConfigError(
        `Invalid ITFLOW_FILE_READ_EXTENSIONS "${raw}": "none" turns reading off and cannot be combined with file extensions.`,
      );
    }
    return [];
  }
  return [...extensions];
}

export function parseConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
  argv: readonly string[] = [],
): ParseCliResult {
  const cli = parseCliArgs(argv);
  if (cli.control !== undefined) {
    return { kind: 'control', action: cli.control };
  }

  const baseUrl = normalizeBaseUrl(cli.url ?? env.ITFLOW_URL ?? '');

  const apiKey = (env.ITFLOW_API_KEY ?? '').trim();
  if (apiKey === '') {
    throw new ConfigError(
      'Missing ITFLOW_API_KEY. Set ITFLOW_API_KEY in the environment to an ITFlow API Key.',
    );
  }

  const { modules, corePreset } = parseModules(cli.modules ?? env.ITFLOW_MODULES);
  const timeoutMs = parseTimeoutMs(cli.timeoutMs ?? env.ITFLOW_TIMEOUT_MS);
  const fileReadExtensions = parseFileReadExtensions(
    cli.fileReadExtensions ?? env.ITFLOW_FILE_READ_EXTENSIONS,
  );

  const readOnly =
    cli.readOnly ?? parseBooleanEnv('ITFLOW_READ_ONLY', env.ITFLOW_READ_ONLY, false);
  const allowExternalActions =
    cli.allowExternalActions ??
    parseBooleanEnv(
      'ITFLOW_ALLOW_EXTERNAL_ACTIONS',
      env.ITFLOW_ALLOW_EXTERNAL_ACTIONS,
      false,
    );
  const allowDestructive =
    cli.allowDestructive ??
    parseBooleanEnv(
      'ITFLOW_ALLOW_DESTRUCTIVE',
      env.ITFLOW_ALLOW_DESTRUCTIVE,
      false,
    );

  return {
    kind: 'config',
    config: {
      baseUrl,
      apiKey,
      modules,
      corePreset,
      safety: {
        readOnly,
        allowExternalActions,
        allowDestructive,
      },
      timeoutMs,
      fileReadExtensions,
    },
  };
}

export const CLI_HELP_TEXT = `Usage: itflow-mcp [options]

MCP server for self-hosted ITFlow instances (stdio transport).

Environment variables:
  ITFLOW_URL                     Required. Base URL of your ITFlow Instance (e.g. https://itflow.hyperneon.io)
  ITFLOW_API_KEY                 Required. API Key sent via X-API-Key header
  ITFLOW_MODULES                 Comma-separated modules: ${MODULE_NAMES.join(', ')}, all, or core (default: ${DEFAULT_MODULES.join(',')})
                                 core: only the most used tools, for MCP clients that load every tool up front;
                                 can be combined with modules (core,billing)
  ITFLOW_READ_ONLY               Disable all write tools (default: false)
  ITFLOW_ALLOW_EXTERNAL_ACTIONS  Enable customer-contacting External Actions (default: false)
  ITFLOW_ALLOW_DESTRUCTIVE       Enable permanent delete tools (default: false)
  ITFLOW_TIMEOUT_MS              HTTP timeout in ms (default: ${DEFAULT_TIMEOUT_MS})
  ITFLOW_FILE_READ_EXTENSIONS    File types whose content can be read; replaces the default, "none" turns it off
                                 (default: ${DEFAULT_FILE_READ_EXTENSIONS.join(',')})

Options (override environment variables):
  --url <url>                    Override ITFLOW_URL
  --modules <list>               Override ITFLOW_MODULES
  --read-only / --no-read-only   Toggle read-only mode
  --allow-external-actions       Enable Tier 2 External Actions
  --no-allow-external-actions    Disable Tier 2 External Actions
  --allow-destructive            Enable Tier 3 permanent deletes
  --no-allow-destructive         Disable Tier 3 permanent deletes
  --timeout-ms <ms>              Override ITFLOW_TIMEOUT_MS
  --file-read-extensions <list>  Override ITFLOW_FILE_READ_EXTENSIONS
  -h, --help                     Show this help text
  -v, --version                  Show version
`;
