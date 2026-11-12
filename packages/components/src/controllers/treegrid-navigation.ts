import type { ReactiveController, ReactiveControllerHost } from 'lit';

const FOCUSABLE = 'a,button,input,td>[tabindex]';

export type TreegridHost = ReactiveControllerHost & HTMLElement & { readonly renderRoot: HTMLElement | DocumentFragment };

/** The W3C APG treegrid keyboard and focus model over the host's `tbody`: one tab stop, row and cell focus, arrows, Home/End, Enter, and which rows are open. The host renders `aria-expanded` from `isOpen` and binds the four handlers on its `tbody`. */
export class TreegridNavigation implements ReactiveController {
  private open = new Map<string, boolean>();
  private fresh = true;
  private prevFocus: Element | null = null;
  private tabbingRow: HTMLTableRowElement | null = null;

  constructor(private host: TreegridHost) {
    host.addController(this);
  }

  // Tab stops are set once per set of rows: re-rendering an expand or collapse keeps the row that has the tab stop.
  hostUpdated(): void {
    if (!this.fresh) return;
    const rows = this.rows();
    if (rows.length === 0) return;
    this.fresh = false;
    this.tabbingRow = null;
    this.prevFocus = null;
    this.setTabIndexOfFocusableElements(this.tbody()!, -1);
    rows.forEach((row, i) => {
      row.tabIndex = i === 0 ? 0 : -1;
    });
  }

  /** Whether the row at `key` is open: as the user left it, or `initial`. */
  isOpen(key: string, initial: boolean): boolean {
    return this.open.get(key) ?? initial;
  }

  /** Opens every row that has children. */
  expandAll(): void {
    for (const row of this.rows()) {
      if (this.isExpandable(row)) this.open.set(row.dataset.key!, true);
    }
    this.host.requestUpdate();
  }

  /** Forgets what the user opened and closed, and gives the first row the tab stop again: for new rows. */
  reset(): void {
    this.open.clear();
    this.fresh = true;
  }

  onKeyDown = (event: KeyboardEvent): void => {
    const numModifiers = Number(event.ctrlKey) + Number(event.altKey) + Number(event.shiftKey) + Number(event.metaKey);
    const ctrlOnly = numModifiers === 1 && event.ctrlKey;
    if (numModifiers > 0 && !ctrlOnly) return;

    switch (event.key) {
      case 'ArrowDown':
        this.moveByRow(1);
        break;
      case 'ArrowUp':
        this.moveByRow(-1);
        break;
      case 'ArrowLeft':
        if (this.isEditableFocused()) return;
        if (this.isRowFocused()) {
          if (!this.changeExpanded(false)) this.moveByRow(-1, true);
        } else {
          this.moveByCol(-1);
        }
        break;
      case 'ArrowRight':
        if (this.isEditableFocused()) return;
        if (!this.isRowFocused() || !this.changeExpanded(true)) this.moveByCol(1);
        break;
      case 'Home':
        if (this.isEditableFocused()) return;
        if (ctrlOnly) this.moveToExtremeRow(-1);
        else this.moveToExtreme(-1);
        break;
      case 'End':
        if (this.isEditableFocused()) return;
        if (ctrlOnly) this.moveToExtremeRow(1);
        else this.moveToExtreme(1);
        break;
      case 'Enter':
        // Only an Enter that toggles a row is taken, so Enter still follows a link in a cell.
        if (!this.primaryAction()) return;
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  onClick = (event: MouseEvent): void => {
    const expander = (event.target as Element).closest('[data-expander]');
    const row = expander && this.containingRow(expander);
    if (row && this.isExpandable(row)) this.changeExpanded(!this.isExpanded(row), row);
  };

  onDblClick = (event: MouseEvent): void => {
    const row = this.containingRow(event.target as Element);
    if (row && this.isExpandable(row)) {
      this.changeExpanded(!this.isExpanded(row), row);
      event.preventDefault();
    }
  };

  onFocusIn = (event: FocusEvent): void => {
    const target = event.target as Element;
    const newFocus = this.tbody()?.contains(target) ? target : null;
    const oldRow = this.tabbingRow;
    if (oldRow) this.enableTabbingInRow(false, oldRow);
    if (this.prevFocus?.localName === 'td') this.prevFocus.removeAttribute('tabindex');

    if (newFocus) {
      if (oldRow) oldRow.tabIndex = -1;
      const row = this.rowWithFocus();
      if (row) {
        row.tabIndex = 0;
        this.enableTabbingInRow(true, row);
      }
    }
    this.prevFocus = newFocus;
  };

  private get active(): Element | null {
    return (this.host.renderRoot as ShadowRoot).activeElement;
  }

  private tbody(): HTMLTableSectionElement | null {
    return this.host.renderRoot.querySelector('tbody');
  }

  private rows(): HTMLTableRowElement[] {
    return [...(this.tbody()?.rows ?? [])];
  }

  private navigableRows(): HTMLTableRowElement[] {
    return this.rows().filter((row) => !row.hidden);
  }

  private cols(row: HTMLTableRowElement): HTMLTableCellElement[] {
    return [...row.cells];
  }

  private focusables(root: Element): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  }

  private setTabIndexOfFocusableElements(root: Element, tabIndex: number): void {
    for (const el of this.focusables(root)) el.tabIndex = tabIndex;
  }

  private focus(el: HTMLElement): void {
    el.tabIndex = 0;
    el.focus();
  }

  private focusCell(cell: HTMLTableCellElement): void {
    this.focus(this.focusables(cell)[0] ?? cell);
  }

  private containingRow(start: Element | null): HTMLTableRowElement | null {
    if (!start || !this.tbody()?.contains(start)) return null;
    return start.closest('tr');
  }

  private rowWithFocus(): HTMLTableRowElement | null {
    return this.containingRow(this.active);
  }

  private isRowFocused(): boolean {
    const row = this.rowWithFocus();
    return row !== null && row === this.active;
  }

  private isEditableFocused(): boolean {
    return this.active?.localName === 'input';
  }

  private colWithFocus(row: HTMLTableRowElement | null): HTMLTableCellElement | null {
    const active = this.active;
    if (!row || !active || !row.contains(active)) return null;
    return active.closest('td');
  }

  private enableTabbingInRow(on: boolean, row: HTMLTableRowElement): void {
    this.setTabIndexOfFocusableElements(row, on ? 0 : -1);
    if (on) this.tabbingRow = row;
    else if (this.tabbingRow === row) this.tabbingRow = null;
  }

  private restrictIndex(index: number, count: number): number {
    if (index < 0) return 0;
    return index >= count ? index - 1 : index;
  }

  private level(row: HTMLTableRowElement): number {
    return parseInt(row.getAttribute('aria-level') ?? '', 10);
  }

  // With a level change required, Down moves only to a child directly below and Up to the nearest row one level up.
  private moveByRow(direction: number, requireLevelChange = false): void {
    const currentRow = this.rowWithFocus();
    const requiredLevel = requireLevelChange && currentRow ? this.level(currentRow) + direction : 0;
    const rows = this.navigableRows();
    let rowIndex = currentRow ? rows.indexOf(currentRow) : -1;
    let maxDistance = requireLevelChange && direction === 1 ? 1 : NaN;

    do {
      if (maxDistance-- === 0) return;
      rowIndex = this.restrictIndex(rowIndex + direction, rows.length);
    } while (requiredLevel && requiredLevel !== this.level(rows[rowIndex]));

    if (!this.focusSameColInDifferentRow(currentRow, rows[rowIndex])) this.focus(rows[rowIndex]);
  }

  private focusSameColInDifferentRow(fromRow: HTMLTableRowElement | null, toRow: HTMLTableRowElement): boolean {
    const currentCol = this.colWithFocus(fromRow);
    if (!fromRow || !currentCol) return false;
    const index = this.cols(fromRow).indexOf(currentCol);
    if (index < 0) return false;
    this.focusCell(this.cols(toRow)[index]);
    return true;
  }

  private moveByCol(direction: number): void {
    const currentRow = this.rowWithFocus();
    if (!currentRow) return;
    const cols = this.cols(currentRow);
    const currentCol = this.colWithFocus(currentRow);
    const newIndex = currentCol || direction < 0 ? cols.indexOf(currentCol!) + direction : 0;
    if (newIndex < 0) {
      this.focus(currentRow);
      return;
    }
    this.focusCell(cols[this.restrictIndex(newIndex, cols.length)]);
  }

  private moveToExtreme(direction: number): void {
    const currentRow = this.rowWithFocus();
    if (!currentRow) return;
    if (this.colWithFocus(currentRow)) {
      const cols = this.cols(currentRow);
      this.focusCell(cols[direction < 0 ? 0 : cols.length - 1]);
    } else {
      this.moveToExtremeRow(direction);
    }
  }

  private moveToExtremeRow(direction: number): void {
    const rows = this.navigableRows();
    const newRow = rows[direction > 0 ? rows.length - 1 : 0];
    if (!this.focusSameColInDifferentRow(this.rowWithFocus(), newRow)) this.focus(newRow);
  }

  private isExpandable(row: HTMLTableRowElement): boolean {
    return row.hasAttribute('aria-expanded');
  }

  private isExpanded(row: HTMLTableRowElement): boolean {
    return row.getAttribute('aria-expanded') === 'true';
  }

  /** Opens or closes `row` (default: the focused one); false when it has no children or is already so. */
  private changeExpanded(doExpand: boolean, row = this.rowWithFocus()): boolean {
    if (!row || !this.isExpandable(row) || this.isExpanded(row) === doExpand) return false;
    this.open.set(row.dataset.key!, doExpand);
    this.host.requestUpdate();
    return true;
  }

  // Enter in the first cell of a row with children toggles it.
  private primaryAction(): boolean {
    const row = this.rowWithFocus();
    if (!row || row === this.active) return false;
    if (this.colWithFocus(row) !== this.cols(row)[0]) return false;
    return this.changeExpanded(!this.isExpanded(row), row);
  }
}
