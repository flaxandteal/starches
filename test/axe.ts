import axe from 'axe-core';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

/** Runs axe-core (WCAG 2.2 AA tags) on el and throws a summary naming each violated rule. */
export async function expectNoAxeViolations(el: Element, opts: axe.RunOptions = {}): Promise<void> {
  const { violations } = await axe.run(el, {
    runOnly: { type: 'tag', values: WCAG_TAGS },
    ...opts
  });
  if (violations.length === 0) return;
  const summary = violations
    .map(v => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map(n => `    ${n.target.join(' ')}`).join('\n')}`)
    .join('\n');
  throw new Error(`${violations.length} axe violation(s):\n${summary}`);
}
