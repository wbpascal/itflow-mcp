import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  DEFAULT_MODULES,
  DEFAULT_TIMEOUT_MS,
  MODULE_NAMES,
  normalizeBaseUrl,
  parseConfig,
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
    expect(parseModules(undefined)).toEqual([...DEFAULT_MODULES]);
    expect(parseModules('')).toEqual([...DEFAULT_MODULES]);
  });

  it('parses deduplicated module lists and supports all', () => {
    expect(parseModules('clients, support, clients')).toEqual(['clients', 'support']);
    expect(parseModules('all')).toEqual([...MODULE_NAMES]);
    expect(parseModules('clients,all')).toEqual([...MODULE_NAMES]);
  });

  it('rejects unknown module names', () => {
    expect(() => parseModules('clients,credentials')).toThrow(ConfigError);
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
      safety: {
        readOnly: false,
        allowExternalActions: false,
        allowDestructive: false,
      },
      timeoutMs: DEFAULT_TIMEOUT_MS,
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
      },
      [
        '--url=https://staging.hyperneon.io/itflow/',
        '--modules',
        'clients,support',
        '--no-read-only',
        '--allow-destructive',
        '--allow-external-actions',
        '--timeout-ms=15000',
      ],
    );

    expect(parsed.kind).toBe('config');
    if (parsed.kind !== 'config') return;

    expect(parsed.config).toEqual({
      baseUrl: 'https://staging.hyperneon.io/itflow',
      apiKey: 'secret-key-123',
      modules: ['clients', 'support'],
      safety: {
        readOnly: false,
        allowExternalActions: true,
        allowDestructive: true,
      },
      timeoutMs: 15_000,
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
