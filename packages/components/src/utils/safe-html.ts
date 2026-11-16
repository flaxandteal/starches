import DOMPurify from 'dompurify';
import { marked } from 'marked';

/** Markdown rendered to HTML and sanitised with DOMPurify. */
export function markdownToSafeHtml(source: string): string {
  return DOMPurify.sanitize(marked.parse(source, { async: false }));
}
