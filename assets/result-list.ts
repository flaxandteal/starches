import * as PagefindModularUI from "@pagefind/modular-ui";

const scrolls = (el: HTMLElement): boolean => {
  const overflowY = window.getComputedStyle(el).overflowY;
  return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight;
};

/** Nearest ancestor that really scrolls, or null (the viewport) when none does. */
export const scrollRoot = (el: HTMLElement | null): HTMLElement | null => {
  for (let node = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (scrolls(node)) return node;
  }
  return null;
};

const toNodes = (rendered: unknown): Node[] => {
  if (rendered instanceof Element) return [rendered];
  if (Array.isArray(rendered)) return rendered;
  const wrap = document.createElement("div");
  wrap.innerHTML = String(rendered);
  return [...wrap.childNodes];
};

/**
 * Pagefind's ResultList, but cards load as they enter the box that actually scrolls.
 * Pagefind picks the first ancestor with overflow set, which on themes where the list grows to fit
 * its cards never scrolls, so every card counts as visible and every fragment is fetched.
 * Pagefind builds each card's observer as it appends the placeholders, before the list has any height,
 * so this re-implements register() to measure after they are all in.
 */
export class ResultList extends (PagefindModularUI as any).ResultList {
  register(instance: any) {
    let search = 0;
    instance.on("results", async (found: any) => {
      if (!this.containerEl) return;
      const thisSearch = ++search;
      this.containerEl.innerHTML = "";
      const placeholders: Node[][] = await Promise.all(
        found.results.map(async () => toNodes(await this.placeholderTemplate())),
      );
      if (thisSearch !== search) return;
      placeholders.forEach((nodes) => this.append(nodes));

      const loaders = new Map<Element, () => void>();
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer.unobserve(entry.target);
            loaders.get(entry.target)?.();
          }
        },
        { root: scrollRoot(this.containerEl), rootMargin: "0px", threshold: 0.01 },
      );
      found.results.forEach((result: any, i: number) => {
        const nodes = placeholders[i];
        loaders.set(nodes[0] as Element, async () => {
          const data = await result.data();
          const cards = toNodes(await this.resultTemplate(data));
          nodes.slice(1).forEach((node) => (node as ChildNode).remove());
          (nodes[0] as ChildNode).replaceWith(...cards);
        });
        observer.observe(nodes[0] as Element);
      });
    });

    instance.on("loading", () => {
      search++;
      if (this.containerEl) this.containerEl.innerHTML = "";
    });
  }
}
