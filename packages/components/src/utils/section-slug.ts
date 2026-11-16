/** The `name` a section of the page plan goes by: its title in lowercase, words joined by hyphens. */
export function sectionSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
