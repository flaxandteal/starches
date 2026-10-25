import { ContextConsumer } from '@lit/context';
import { Task, TaskStatus } from '@lit/task';
import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { recordContext } from './context.js';
import { define } from './define.js';
import { downloadRecordPdf } from './pdf-document.js';
import { structure, token } from './styles.js';

/** A button that downloads the record as a PDF; slot your own `<button>`, or the default one shows. Nothing until the record has its rendered page plan. */
export class PdfExport extends LitElement {
  static properties = {
    label: {},
    busyLabel: { attribute: 'busy-label' },
    errorLabel: { attribute: 'error-label' },
  };
  static styles = [
    structure,
    css`
      :host { display: inline-block; }
      button { box-sizing: border-box; min-block-size: 1.5rem; min-inline-size: 1.5rem; }
      [part='error'] { color: ${token('color.text.default')}; }
    `,
  ];

  declare label: string;
  declare busyLabel: string;
  declare errorLabel: string;
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });
  private download = new Task(this, {
    task: ([record]) => downloadRecordPdf(record!),
    args: () => [this.record.value] as const,
    autoRun: false,
  });

  constructor() {
    super();
    this.label = 'Download PDF';
    this.busyLabel = 'Preparing PDF';
    this.errorLabel = 'The PDF could not be made. Try again.';
  }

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
    if (!this.record.value?.content) return nothing;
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
