import { ContextConsumer, ContextProvider, createContext } from '@lit/context';
import { brand, eventName, type CoreApi } from '@starches/contracts';
import type { ReactiveControllerHost } from 'lit';

// Symbol.for so separate bundles that each evaluate this module still match.
export const instanceContext = createContext<CoreApi>(Symbol.for(`${brand.slug}:instance`));

/** Makes `instance` available to every component below `element`; `setValue` on the result replaces it. */
export function provideInstance(element: HTMLElement, instance: CoreApi): ContextProvider<typeof instanceContext> {
  return new ContextProvider(element, { context: instanceContext, initialValue: instance });
}

/** Reads the site instance from the nearest provider; with none, the host emits one error event. */
export function consumeInstance(host: ReactiveControllerHost & HTMLElement): ContextConsumer<typeof instanceContext, typeof host> {
  const consumer = new ContextConsumer(host, { context: instanceContext, subscribe: true });
  host.addController({
    hostConnected() {
      if (consumer.value) return;
      const detail = new Error('no site instance provided');
      host.dispatchEvent(new CustomEvent(eventName('error'), { detail, bubbles: true, composed: true }));
    },
  });
  return consumer;
}
