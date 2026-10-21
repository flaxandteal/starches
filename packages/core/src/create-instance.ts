import { CONTRACTS_VERSION, eventName } from '@starches/contracts/runtime';
import type { CoreEventName, CoreEventDetail, ExtensionPoints, SiteInstance, SitePlugin } from '@starches/contracts/runtime';

interface Slot {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  provided: boolean;
}

/** One instance: a provider registry where the first `provide` per name wins, typed events on `target`, extension points and plugins. */
export function createSiteInstance({ target = new EventTarget() }: { target?: EventTarget } = {}): SiteInstance {
  const slots = new Map<string, Slot>();
  const extensionLists = new Map<string, unknown[]>();
  const plugins = new Map<string, SitePlugin>();

  function slot(name: string): Slot {
    let found = slots.get(name);
    if (!found) {
      let resolve!: (value: unknown) => void;
      const promise = new Promise<unknown>((r) => { resolve = r; });
      found = { promise, resolve, provided: false };
      slots.set(name, found);
    }
    return found;
  }

  const instance: SiteInstance = {
    provide(name, value) {
      const entry = slot(name);
      if (entry.provided) return;
      entry.provided = true;
      entry.resolve(value);
    },
    get<T = unknown>(name: string) {
      return slot(name).promise as Promise<T>;
    },
    on<N extends CoreEventName>(name: N, fn: (detail: CoreEventDetail[N]) => void) {
      const listener = (event: Event) => fn((event as CustomEvent<CoreEventDetail[N]>).detail);
      target.addEventListener(eventName(name), listener);
      return () => target.removeEventListener(eventName(name), listener);
    },
    emit(name, detail) {
      target.dispatchEvent(new CustomEvent(eventName(name), { detail }));
    },
    extend(point, value) {
      const list = extensionLists.get(point) ?? [];
      list.push(value);
      extensionLists.set(point, list);
    },
    extensions<K extends keyof ExtensionPoints>(point: K) {
      return [...(extensionLists.get(point) ?? [])] as ExtensionPoints[K][];
    },
    use(plugin) {
      const fail = (message: string) => instance.emit('error', new Error(`plugin ${plugin.name}: ${message}`));
      const major = Number.parseInt(plugin.requires?.contracts ?? '', 10);
      if (!Number.isNaN(major) && major !== CONTRACTS_VERSION) {
        fail(`needs contracts ${plugin.requires.contracts}, this is ${CONTRACTS_VERSION}`);
        return;
      }
      const existing = plugins.get(plugin.name);
      if (existing) {
        if (existing.version !== plugin.version) {
          fail(`already registered at version ${existing.version}, not ${plugin.version}`);
        }
        return;
      }
      plugins.set(plugin.name, plugin);
      try {
        Promise.resolve(plugin.setup(instance)).catch((e) => fail(`setup failed: ${e}`));
      } catch (e) {
        fail(`setup failed: ${e}`);
      }
    },
  };
  return instance;
}
