import { brand } from '@starches/contracts/runtime';
import type { NormalisedConfig } from '@starches/contracts';
import { StarchesConfiguration, resolveConfigurationWith } from './managers.js';
import { readConfigBlock } from './config-block.js';
import { debug, debugWarn } from './debug.js';

// Pages built before the config block carry config on a data attribute or a window global.
function readLegacyConfig(): Record<string, any> | null {
  const configEl = document.getElementById(`${brand.slug}-base-configuration`);
  const configData = configEl?.getAttribute('data-config') || window.STARCHES_BASE_CONFIGURATION;
  if (!configData) return null;
  debugWarn(`config: #${brand.slug}-base-configuration and STARCHES_BASE_CONFIGURATION are deprecated, emit the #${brand.configElementId} block instead`);
  return { [`${brand.slug}_config`]: JSON.parse(configData) };
}

function buildConfig(normaliseConfig: (raw: unknown) => NormalisedConfig) {
  const { config, unknownKeys, warnings } = normaliseConfig(readConfigBlock() ?? readLegacyConfig() ?? {});
  for (const key of unknownKeys) debugWarn(`config: ${key}: unknown key`);
  for (const warning of warnings ?? []) debugWarn(`config: ${warning}`);
  const hasSearch = !!document.getElementById(`${brand.slug}-has-search`) || !!window.STARCHES_HAS_SEARCH;
  const loadedConfiguration = { ...config, hasSearch } as StarchesConfiguration;
  debug("Loaded Starches configuration", loadedConfiguration);
  resolveConfigurationWith(loadedConfiguration);
}

/** Reads the page's config on DOMContentLoaded and provides it as `config`; the site's generator supplies the normaliser for the block it writes. */
export function startConfig(normaliseConfig: (raw: unknown) => NormalisedConfig): void {
  window.addEventListener('DOMContentLoaded', () => buildConfig(normaliseConfig));
}
