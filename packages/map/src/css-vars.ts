// Read map layer styles from CSS custom properties (defined in map.css)
const _rootStyle = getComputedStyle(document.documentElement);
export const cssVar = (name: string, fallback: string): string =>
  _rootStyle.getPropertyValue(name).trim() || fallback;
export const cssNum = (name: string, fallback: number): number => {
  const v = _rootStyle.getPropertyValue(name).trim();
  return v ? parseFloat(v) : fallback;
};
