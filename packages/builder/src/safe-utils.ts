import * as path from 'path';

/**
 * Validate that a resolved path is within an allowed base directory
 * Prevents path traversal attacks
 */
export function validatePathWithinBase(filePath: string, baseDir: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedPath = path.resolve(baseDir, filePath);

  // Check if resolved path starts with base directory
  if (!resolvedPath.startsWith(resolvedBase + path.sep) && resolvedPath !== resolvedBase) {
    throw new Error(`Path traversal detected: ${filePath} is outside ${baseDir}`);
  }

  return resolvedPath;
}

/**
 * Safely construct a file path within a base directory
 * Validates against path traversal and returns absolute path
 */
export function safeJoinPath(baseDir: string, ...segments: string[]): string {
  const joined = path.join(...segments);
  return validatePathWithinBase(joined, baseDir);
}
