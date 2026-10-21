import { describe, expect, it } from "@jest/globals";
import fs from "fs";
import os from "os";
import path from "path";

import { DEFAULT_CONFIG, precompileTemplates } from "../../src/precompile-templates";

describe("precompileTemplates", () => {
  it("compiles templates found by absolute paths into the given file", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "precompile-"));
    fs.writeFileSync(path.join(dir, "card.html"), "<p>{{title}}</p>");
    const config = path.join(dir, "templates.json");
    fs.writeFileSync(config, JSON.stringify({ templateSources: [{ dir, htmlTemplates: ["card.html"] }] }));
    const outFile = path.join(dir, "nested", "out.js");

    await precompileTemplates({ config, outFile });

    const output = fs.readFileSync(outFile, "utf-8");
    expect(output).toContain("window.__PRECOMPILED_TEMPLATES['card'].template = Handlebars.template(");
  });

  it("with no options reads the default config and writes static/js in the cwd", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "precompile-"));
    fs.writeFileSync(path.join(dir, "card.html"), "<p>{{title}}</p>");
    fs.writeFileSync(path.join(dir, DEFAULT_CONFIG), JSON.stringify({ templateSources: [{ dir: ".", htmlTemplates: ["card.html"] }] }));
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      await precompileTemplates();
    } finally {
      process.chdir(cwd);
    }
    expect(fs.readFileSync(path.join(dir, "static", "js", "precompiled-templates.js"), "utf-8")).toContain("['card'].template");
  });
});
