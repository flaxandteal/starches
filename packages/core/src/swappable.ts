import { siteInstance } from './create-instance.js';

/** Calls the function a site provided under `name`, or `fallback` when it provided none or the swap throws (which emits `error`). */
export async function callSwappable<A extends unknown[], R>(name: string, fallback: (...args: A) => Promise<R>, ...args: A): Promise<R> {
  const site = siteInstance();
  if (!site.has(name)) return fallback(...args);
  try {
    const swapped = await site.get<(...args: A) => Promise<R>>(name);
    return await swapped(...args);
  } catch (error) {
    site.emit('error', error instanceof Error ? error : new Error(String(error)));
    return fallback(...args);
  }
}
