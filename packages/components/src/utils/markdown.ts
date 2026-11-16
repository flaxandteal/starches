import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { markdownToSafeHtml } from './safe-html.js';

/** Sanitised markdown as template content: the one place a component puts HTML from data into its template. */
export function markdownHtml(source: string) {
  return unsafeHTML(markdownToSafeHtml(source));
}
