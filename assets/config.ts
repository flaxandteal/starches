import { StarchesConfiguration, resolveConfigurationWith } from './managers';
import { readConfigBlock } from './config-block';
import { debug, debugWarn } from './debug';
import { brand } from './generated/brand';
import { normaliseConfig } from './generated/config-runtime.js';

// Pages built before the config block carry config on a data attribute or a window global.
function readLegacyConfig(): Record<string, any> | null {
  const configEl = document.getElementById(`${brand.slug}-base-configuration`);
  const configData = configEl?.getAttribute('data-config') || window.STARCHES_BASE_CONFIGURATION;
  if (!configData) return null;
  debugWarn(`config: #${brand.slug}-base-configuration and STARCHES_BASE_CONFIGURATION are deprecated, emit the #${brand.configElementId} block instead`);
  return { [`${brand.slug}_config`]: JSON.parse(configData) };
}

function buildConfig() {
  const { config, unknownKeys, warnings } = normaliseConfig(readConfigBlock() ?? readLegacyConfig() ?? {});
  for (const key of unknownKeys) debugWarn(`config: ${key}: unknown key`);
  for (const warning of warnings ?? []) debugWarn(`config: ${warning}`);
  const hasSearch = !!document.getElementById(`${brand.slug}-has-search`) || !!window.STARCHES_HAS_SEARCH;
  const loadedConfiguration = { ...config, hasSearch } as StarchesConfiguration;
  debug("Loaded Starches configuration", loadedConfiguration);
  resolveConfigurationWith(loadedConfiguration);
}

window.addEventListener('DOMContentLoaded', async () => {
  buildConfig();
});
