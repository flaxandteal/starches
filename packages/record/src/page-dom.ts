/** Sets the page header's heading and shows it; a theme that overrides the partial with a plain `h1` gets the text instead. */
export function setHeading(el: HTMLElement, heading: string): void {
  if ('heading' in el) el.heading = heading;
  else el.innerText = heading;
  el.hidden = false;
}

export function formatTimeElements(): void {
  document.querySelectorAll<HTMLTimeElement>('time').forEach(elt => {
    const date = new Date(elt.dateTime);
    elt.textContent = date.toLocaleDateString();
  });
}
