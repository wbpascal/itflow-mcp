import { describe, expect, it } from 'vitest';
import {
  CLI_HELP_TEXT,
  ConfigError,
  DEFAULT_FILE_READ_EXTENSIONS,
  DEFAULT_MODULES,
  DEFAULT_TIMEOUT_MS,
  MODULE_NAMES,
  normalizeBaseUrl,
  parseConfig,
  parseFileReadExtensions,
  parseModules,
} from '../src/config.js';

describe('normalizeBaseUrl', () => {
  it('normalizes root and subpath URLs and strips trailing /api/v1', () => {
    expect(normalizeBaseUrl('https://itflow.hyperneon.io/')).toBe(
      'https://itflow.hyperneon.io',
    );
    expect(normalizeBaseUrl('https://example.com/itflow///')).toBe(
      'https://example.com/itflow',
    );
    expect(normalizeBaseUrl('https://example.com/itflow/api/v1/')).toBe(
      'https://example.com/itflow',
    );
    expect(normalizeBaseUrl('https://itflow.hyperneon.io/api/v1')).toBe(
      'https://itflow.hyperneon.io',
    );
  });

  it('rejects missing, invalid, or non-http(s) URLs', () => {
    expect(() => normalizeBaseUrl('')).toThrow(ConfigError);
    expect(() => normalizeBaseUrl('not-a-url')).toThrow(ConfigError);
    expect(() => normalizeBaseUrl('ftp://itflow.hyperneon.io')).toThrow(ConfigError);
  });
});

describe('parseModules', () => {
  it('defaults to clients,support,docs', () => {
    const byDefault = { modules: [...DEFAULT_MODULES], corePreset: false };
    expect(parseModules(undefined)).toEqual(byDefault);
    expect(parseModules('')).toEqual(byDefault);
  });

  it('parses deduplicated module lists and supports all', () => {
    expect(parseModules('clients, support, clients').modules).toEqual(['clients', 'support']);
    expect(parseModules('all').modules).toEqual([...MODULE_NAMES]);
    expect(parseModules('clients,all').modules).toEqual([...MODULE_NAMES]);
  });

  it('accepts core on its own and with Modules, without treating it as a Module', () => {
    expect(parseModules('core')).toEqual({ modules: [], corePreset: true });
    expect(parseModules('Core, billing,core')).toEqual({ modules: ['billing'], corePreset: true });
    expect(MODULE_NAMES).not.toContain('core');
    expect(CLI_HELP_TEXT).toMatch(/ITFLOW_MODULES .*\bcore\b/);
  });

  it('rejects unknown module names', () => {
    expect(() => parseModules('clients,credentials')).toThrow(ConfigError);
    expect(() => parseModules('core,credentials')).toThrow(/Valid values: .*core/);
  });
});

describe('parseFileReadExtensions', () => {
  it('uses the default when unset or empty', () => {
    expect(parseFileReadExtensions(undefined)).toEqual([...DEFAULT_FILE_READ_EXTENSIONS]);
    expect(parseFileReadExtensions('  ')).toEqual([...DEFAULT_FILE_READ_EXTENSIONS]);
    expect(CLI_HELP_TEXT).toContain(`default: ${DEFAULT_FILE_READ_EXTENSIONS.join(',')}`);
  });

  it('replaces the default, ignoring case, spaces, a leading dot, and duplicates', () => {
    expect(parseFileReadExtensions(' .CFG, ps1 ,cfg,bat')).toEqual(['cfg', 'ps1', 'bat']);
  });

  it('turns reading off with none on its own only', () => {
    expect(parseFileReadExtensions('None')).toEqual([]);
    expect(() => parseFileReadExtensions('none,txt')).toThrow(/cannot be combined/);
  });

  it('rejects malformed values', () => {
    for (const raw of ['txt,,md', ',', '*', 'tar.gz', '..txt', 'txt md', './txt']) {
      expect(() => parseFileReadExtensions(raw), raw).toThrow(ConfigError);
    }
  });
});

describe('parseConfig', () => {
  const baseEnv = {
    ITFLOW_URL: 'https://itflow.hyperneon.io',
    ITFLOW_API_KEY: 'secret-key-123',
  };

  it('parses defaults cleanly from required env vars', () => {
    const parsed = parseConfig(baseEnv, []);
    expect(parsed.kind).toBe('config');
    if (parsed.kind !== 'config') return;

    expect(parsed.config).toEqual({
      baseUrl: 'https://itflow.hyperneon.io',
      apiKey: 'secret-key-123',
      modules: ['clients', 'support', 'docs'],
      corePreset: false,
      safety: {
        readOnly: false,
        allowExternalActions: false,
        allowDestructive: false,
      },
      timeoutMs: DEFAULT_TIMEOUT_MS,
      fileReadExtensions: ['txt', 'md', 'markdown', 'csv', 'json', 'pdf'],
    });
  });

  it('lets CLI flags override environment variables', () => {
    const parsed = parseConfig(
      {
        ...baseEnv,
        ITFLOW_MODULES: 'clients',
        ITFLOW_READ_ONLY: 'true',
        ITFLOW_ALLOW_DESTRUCTIVE: 'false',
        ITFLOW_ALLOW_EXTERNAL_ACTIONS: 'false',
        ITFLOW_FILE_READ_EXTENSIONS: 'cfg',
      },
      [
        '--url=https://staging.hyperneon.io/itflow/',
        '--modules',
        'clients,support',
        '--no-read-only',
        '--allow-destructive',
        '--allow-external-actions',
        '--timeout-ms=15000',
        '--file-read-extensions',
        'pdf',
      ],
    );

    expect(parsed.kind).toBe('config');
    if (parsed.kind !== 'config') return;

    expect(parsed.config).toEqual({
      baseUrl: 'https://staging.hyperneon.io/itflow',
      apiKey: 'secret-key-123',
      modules: ['clients', 'support'],
      corePreset: false,
      safety: {
        readOnly: false,
        allowExternalActions: true,
        allowDestructive: true,
      },
      timeoutMs: 15_000,
      fileReadExtensions: ['pdf'],
    });
  });

  it('handles --help and --version without requiring env vars', () => {
    expect(parseConfig({}, ['--help'])).toEqual({ kind: 'control', action: 'help' });
    expect(parseConfig({}, ['-v'])).toEqual({ kind: 'control', action: 'version' });
  });

  it('fails fast on missing required env vars or bad flags', () => {
    expect(() => parseConfig({}, [])).toThrow(/ITFLOW_URL/);
    expect(() => parseConfig({ ITFLOW_URL: 'https://itflow.hyperneon.io' }, [])).toThrow(
      /ITFLOW_API_KEY/,
    );
    expect(() => parseConfig({ ...baseEnv, ITFLOW_READ_ONLY: 'maybe' }, [])).toThrow(
      ConfigError,
    );
    expect(() => parseConfig(baseEnv, ['--unknown'])).toThrow(ConfigError);
  });
});
