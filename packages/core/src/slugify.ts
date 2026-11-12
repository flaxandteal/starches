const SLUG_LENGTH = 20;

// Same output as Alizarin's slugify, which the builder uses for register slugs, without loading Alizarin.
export function slugify(name: unknown): string {
  const text = !name || typeof name !== 'string' ? `${name}` : name;
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, SLUG_LENGTH);
  if (text && !slug) {
    throw new Error(`Slugification resulted in empty string for input: ${text}`);
  }
  return slug;
}
