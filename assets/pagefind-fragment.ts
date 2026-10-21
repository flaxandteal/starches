import { createFragmentLoader } from '@starches/core/pagefind';
import { loadManifest, outputUrl } from './manifest';

export { decodeFragment } from '@starches/core/pagefind';

/** Card data for a Pagefind hash, fetched once per page; hashes are build-scoped, so nothing is persisted. */
export const loadFragment = createFragmentLoader({
  baseUrl: async () => outputUrl(await loadManifest(), 'text', '/pagefind'),
});
