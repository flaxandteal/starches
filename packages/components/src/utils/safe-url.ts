const SAFE_SCHEME = /^(https?|mailto):/i;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Returns the URL if it is http(s), mailto or relative, else undefined. */
export function safeUrl(value: string): string | undefined {
  // Browsers ignore whitespace and control characters inside a scheme ("java\nscript:").
  const compact = value.replace(/[\u0000- ]/g, '');
  if (ANY_SCHEME.test(compact) && !SAFE_SCHEME.test(compact)) return undefined;
  return value;
}
