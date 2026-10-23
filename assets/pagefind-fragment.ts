import { createFragmentLoader } from '@starches/pagefind/pagefind';
import { loadManifest, outputUrl } from './manifest';

export { decodeFragment } from '@starches/pagefind/pagefind';

/** Card data for a Pagefind hash, fetched once per page; hashes are build-scoped, so nothing is persisted. */
export const loadFragment = createFragmentLoader({
  baseUrl: async () => outputUrl(await loadManifest(), 'text', '/pagefind'),
});
