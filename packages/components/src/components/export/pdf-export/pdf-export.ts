import { consume } from '@lit/context';
import { Task, TaskStatus } from '@lit/task';
import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import { downloadRecordPdf } from '../pdf-document/pdf-document.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** A button that downloads the record as a PDF; slot your own `<button>`, or the default one shows. Nothing until the record has its rendered page plan. */
export class PdfExport extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        display: inline-block;
      }

      button {
        box-sizing: border-box;
        min-block-size: 1.5rem;
        min-inline-size: 1.5rem;
      }

      [part='error'] {
        color: ${token('color.text.default')};
      }
    `,
  ];

  @property()
  label: string = 'Download PDF';

  @property({ attribute: 'busy-label' })
  busyLabel: string = 'Preparing PDF';

  @property({ attribute: 'error-label' })
  errorLabel: string = 'The PDF could not be made. Try again.';

  @consume({ context: recordContext, subscribe: true })
  @state()
  record?: AssetRecord;

  private download = new Task(this, {
    task: ([record]) => downloadRecordPdf(record!),
    args: () => [this.record] as const,
    autoRun: false,
  });

  // The slotted button is the template's own; the component only sets its state.
  updated(): void {
    const button = this.querySelector<HTMLButtonElement>(':scope > button');
    if (!button) return;
    const pending = this.download.status === TaskStatus.PENDING;
    button.disabled = pending;
    button.setAttribute('aria-busy', String(pending));
  }

  private run(): void {
    if (this.download.status !== TaskStatus.PENDING) this.download.run();
  }

  render() {
    if (!this.record?.content) return nothing;
    const pending = this.download.status === TaskStatus.PENDING;

    return html`<slot @click=${this.run}>
        <button type="button" part="button" ?disabled=${pending} aria-busy=${String(pending)}>${this.label}</button>
      </slot>
      ${this.download.render({
        pending: () => html`<span part="status" role="status">${this.busyLabel}</span>`,
        error: () => html`<span part="error" role="alert">${this.errorLabel}</span>`,
      })}`;
  }
}

define('pdf-export', PdfExport);

type PdfExportTag = Record<`${typeof brand.elementPrefix}-pdf-export`, PdfExport>;

declare global {
  interface HTMLElementTagNameMap extends PdfExportTag {}
}
