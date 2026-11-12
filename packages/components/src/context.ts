import { ContextConsumer, ContextProvider, createContext } from '@lit/context';
import { eventName, type CoreApi } from '@starches/contracts/runtime';
import type { ReactiveControllerHost } from 'lit';
import type { RenderedPage } from '@starches/templates/runtime';

export const instanceContext = createContext<CoreApi>(Symbol('instance'));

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

/** An image of the record, as the gallery and PDF export take it. */
export interface ImageInput {
  name: string;
  alt: string;
  caption: string;
  previewUrl?: string;
  originalUrl?: string;
  type?: string;
}

/** Where the record sits in the search it was opened from. */
export interface AssetNavigation {
  position?: number;
  total?: number;
  prevHref?: string;
  nextHref?: string;
  trail: { term?: string; filters: Record<string, string[]>; area: boolean; backHref: string };
}

/** The record an asset page shows; `content` is its rendered page plan, unset when the model has none, and `markdown` is the full view's. */
export interface AssetRecord {
  id: string;
  graphId: string;
  title: string;
  publicView: boolean;
  markdown?: string;
  nodes: Map<string, unknown>;
  images: ImageInput[];
  navigation?: AssetNavigation;
  content?: RenderedPage;
  /** The record's point and shape from the builder's metadata, for the record map. */
  location?: [number, number] | null;
  geometry?: unknown;
  /** Whether the record map shows: the page template's `map` switch, always on in the full view. */
  map?: boolean;
}

export const recordContext = createContext<AssetRecord | undefined>(Symbol('record'));
