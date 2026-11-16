import DOMPurify from 'dompurify';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { markdownToSafeHtml } from './safe-html.js';

/** Sanitised markdown as template content: with `sanitisedHtml`, the only place a component puts HTML from data into its template. */
export function markdownHtml(source: string) {
  return unsafeHTML(markdownToSafeHtml(source));
}

/** HTML sanitised with DOMPurify, as template content. */
export function sanitisedHtml(source: string) {
  return unsafeHTML(DOMPurify.sanitize(source));
}
