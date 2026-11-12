// Modules with no published types: Hugo's build-time params, and the parts of Pagefind's modular UI this folder uses.

declare module '@params' {
  export const carousel: any;
}

declare module '@pagefind/modular-ui';

declare module '@pagefind/modular-ui/helpers/element-builder' {
  export default class El {
    element: HTMLElement;
    constructor(tagname: string);
    id(s: string): this;
    class(s: string): this;
    attrs(obj: Record<string, string | boolean>): this;
    text(t: string): this;
    addTo(el: El | HTMLElement): HTMLElement;
  }
}

declare module '@pagefind/modular-ui/components/filterPills' {
  export class FilterPills {
    constructor(opts?: object);
    wrapper: HTMLElement;
    pillContainer: HTMLElement;
    available: [string, number][];
    selected: string[];
    filter: string;
    alwaysShow: boolean;
    selectMultiple: boolean;
    pillInner: (val: string, count: number) => string;
    initContainer(selector: string): void;
    update(): void;
    pushFilters(): void;
  }
}
