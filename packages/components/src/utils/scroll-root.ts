/** The parent in the flattened tree: across a shadow root it is the host. */
function parentOf(node: HTMLElement): HTMLElement | null {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? (root.host as HTMLElement) : null;
}

function scrolls(el: HTMLElement): boolean {
  const overflowY = window.getComputedStyle(el).overflowY;
  return (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight;
}

/** Nearest ancestor that really scrolls, or null (the viewport) when none does. */
export function scrollRoot(el: HTMLElement | null): HTMLElement | null {
  for (let node = el; node && node !== document.body && node !== document.documentElement; node = parentOf(node)) {
    if (scrolls(node)) return node;
  }
  return null;
}
