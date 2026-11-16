import { createContext } from '@lit/context';

/** Whether "Open all / Close all" last opened or closed the accordions below it. */
export interface OpenAll {
  open: boolean;
}

export const openAllContext = createContext<OpenAll | undefined>(Symbol('open-all'));
