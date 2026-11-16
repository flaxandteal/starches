type Updating = HTMLElement & { updateComplete: Promise<boolean> };

/** Waits for every custom element below `root` to update, then for those inside their shadow roots. */
export async function settle(root: ParentNode): Promise<void> {
  const elements = [...root.querySelectorAll<Updating>('*')].filter((el) => el.tagName.includes('-'));
  await Promise.all(elements.map((el) => el.updateComplete));
  for (const el of elements) if (el.shadowRoot) await settle(el.shadowRoot);
}

/** The text a reader gets from a node, through every shadow root below it. */
export function deepText(node: Node): string {
  const own = node instanceof Element && node.shadowRoot ? deepText(node.shadowRoot) : '';
  const children = [...node.childNodes].map((child) => (child.nodeType === Node.TEXT_NODE ? child.textContent : deepText(child))).join(' ');
  return `${own} ${children}`.replace(/\s+/g, ' ').trim();
}
