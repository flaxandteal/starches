import { brand } from '@starches/contracts/runtime';

/** Parses the site config block the layouts emit; null when the page has none or it is not JSON. */
export function readConfigBlock(): Record<string, any> | null {
  const text = document.getElementById(brand.configElementId)?.textContent;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    console.error(`config: #${brand.configElementId} is not valid JSON`, e);
    return null;
  }
}
