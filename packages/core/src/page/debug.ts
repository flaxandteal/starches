// Console logging that only prints when the page is not a production build.

import { readConfigBlock } from './config-block.js';

// @ts-ignore
export const isDebug = readConfigBlock()?.isProduction === false || (typeof window !== 'undefined' && window.STARCHES_IS_PRODUCTION === false);

export function debug(...args: any[]): void {
  if (isDebug) {
    console.log(...args);
  }
}

export function debugWarn(...args: any[]): void {
  if (isDebug) {
    console.warn(...args);
  }
}

/** For critical errors, use console.error directly: this one is silent in production. */
export function debugError(...args: any[]): void {
  if (isDebug) {
    console.error(...args);
  }
}
