import { ConfigError } from '../src/config.js';
import { evalConfig } from './session.js';

export interface Setup {
  id: string;
  label: string;
  /** Value of ITFLOW_MODULES; undefined for the default profile. */
  modules: string | undefined;
  toolSearch: boolean;
  /** Whether the success rate has to reach the pass bar, or is only there to compare with. */
  mustPass: boolean;
}

export const SETUPS: readonly Setup[] = [
  { id: 'default-search', label: 'default, tool search', modules: undefined, toolSearch: true, mustPass: true },
  { id: 'default-full', label: 'default, all loaded', modules: undefined, toolSearch: false, mustPass: false },
  { id: 'core-full', label: '`core`, all loaded', modules: 'core', toolSearch: false, mustPass: true },
  { id: 'all-search', label: '`all`, tool search', modules: 'all', toolSearch: true, mustPass: false },
];

/** Why this version of the server cannot run the setup, or undefined when it can. */
export function unavailable(setup: Setup): string | undefined {
  try {
    evalConfig(setup.modules);
    return undefined;
  } catch (error) {
    if (error instanceof ConfigError) return error.message;
    throw error;
  }
}
