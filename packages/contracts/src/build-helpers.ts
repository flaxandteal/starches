import * as fs from 'node:fs';
import type { BuildContext } from './builder.js';

/** A value an earlier step left in `ctx.shared`, or an error naming who asked too early. */
export function sharedResult<T>(ctx: BuildContext, key: string, asker: string, step = `the ${key} emitter`): T {
  const result = ctx.shared[key] as T | undefined;
  if (!result) {
    throw new Error(`${asker} needs ${step} to run first: nothing in ctx.shared.${key}`);
  }
  return result;
}

/**
 * Safely parse JSON with error context
 */
export function safeJsonParse<T = any>(jsonString: string, context: string): T {
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    throw new Error(`Failed to parse JSON in ${context}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Safely parse JSON from file
 */
export async function safeJsonParseFile<T = any>(filePath: string): Promise<T> {
  try {
    const content = await fs.promises.readFile(filePath, 'utf-8');
    return safeJsonParse<T>(content, `file: ${filePath}`);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error(`File not found: ${filePath}`);
    }
    throw error;
  }
}

/**
 * Safely parse JSON from file synchronously
 */
export function safeJsonParseFileSync<T = any>(filePath: string): T {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return safeJsonParse<T>(content, `file: ${filePath}`);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error(`File not found: ${filePath}`);
    }
    throw error;
  }
}
