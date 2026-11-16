import { ContextProvider } from '@lit/context';
import type { ReactiveControllerHost } from 'lit';
import { openAllContext } from '../context/open-all.js';

/** State for an "Open all / Close all" control: `toggle()` opens or closes every accordion below the host, starting from all open. */
export class OpenAllController {
  open = true;
  private provider: ContextProvider<typeof openAllContext>;

  constructor(private host: ReactiveControllerHost & HTMLElement) {
    this.provider = new ContextProvider(host, { context: openAllContext });
  }

  toggle = (): void => {
    this.open = !this.open;
    this.provider.setValue({ open: this.open });
    this.host.requestUpdate();
  };
}
