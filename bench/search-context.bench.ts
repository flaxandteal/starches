import { bench, vi } from "vitest";
import { brand } from "../assets/generated/brand";

vi.mock("../assets/debug", () => ({ debug: () => {}, debugWarn: () => {}, debugError: () => {} }));

(window as any).STARCHES_BASE_CONFIGURATION = JSON.stringify({ allowSearchContext: true });
const { getSelectionPolygon } = await import("../assets/searchContext");
window.dispatchEvent(new Event("DOMContentLoaded"));

const polygon = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
const refs = Array.from({ length: 300 }, (_, i) => ({ id: `id-${i}`, slug: `slug-${i}` }));
sessionStorage.setItem(`${brand.slug}_search_context`, JSON.stringify({ resultIds: refs, searchParams: {}, timestamp: 1 }));
window.history.replaceState({}, "", `/search/?searchTerm=castle&selectionPolygon=${encodeURIComponent(JSON.stringify(polygon))}`);

bench("search context: 3 reads, 300 stored refs", async () => {
  for (let i = 0; i < 3; i++) await getSelectionPolygon();
});

bench("search context: 10 map moves", async () => {
  for (let i = 0; i < 10; i++) await getSelectionPolygon();
});
