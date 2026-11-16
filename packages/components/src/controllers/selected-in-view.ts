import { brand } from '@starches/contracts/runtime';
import type { ReactiveController } from 'lit';
import type { ResultList } from '../components/search/result-list/result-list.js';

/** Keeps the card of `selectedId` in view after each `ids` change, focuses it once when first selected, and reports when it has left `ids`. */
export class SelectedInView implements ReactiveController {
  private ids: string[] | undefined;
  private selectedId: string | undefined;
  private wantsFocus = false;

  constructor(private host: ResultList) {
    host.addController(this);
  }

  // Runs before Motion measures where cards ended up, so the scroll is part of the move it animates.
  hostUpdated(): void {
    const { ids, selectedId } = this.host;
    const reselected = selectedId !== this.selectedId;
    const changed = reselected || ids !== this.ids;
    this.ids = ids;
    this.selectedId = selectedId;
    // Focus already elsewhere (a popup, the map) is left where it is.
    if (reselected) this.wantsFocus = document.activeElement === document.body || this.host.matches(':focus-within');
    if (!selectedId) return;
    if (!ids.includes(selectedId)) {
      this.wantsFocus = false;
      if (changed) this.host.dispatchEvent(new CustomEvent(`${brand.eventPrefix}deselect`, { bubbles: true, composed: true }));
      return;
    }
    if (changed) this.host.renderRoot.querySelector(`li[data-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' });
    // A placeholder takes focus once its card has loaded, on a later update.
    if (this.wantsFocus && this.host.focusCard(selectedId)) this.wantsFocus = false;
  }
}
