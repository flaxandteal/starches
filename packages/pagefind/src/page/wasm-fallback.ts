// A classic script, loaded before Pagefind's module scripts, so every Pagefind file can fall back to its base64 `.txt` copy.
import { wrapFetchWithTextFallback } from '../pagefind.js';

window.fetch = wrapFetchWithTextFallback(window.fetch);
