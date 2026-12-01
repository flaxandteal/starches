import { describe, expect, it } from "@jest/globals";
import { SlugGenerator } from "../../src/slug-generator";

describe("SlugGenerator", () => {
  it("gives three distinct slugs to three records with the same title and id prefix", async () => {
    const generator = new SlugGenerator();
    const asset = { id: "abcdef-1" };
    const slugs = [
      await generator.toSlug("Old Mill", asset, undefined),
      await generator.toSlug("Old Mill", asset, undefined),
      await generator.toSlug("Old Mill", asset, undefined),
    ];
    expect(slugs).toEqual(["old-mill-abcdef", "old-mill-abcdef-2", "old-mill-abcdef-3"]);
  });
});
