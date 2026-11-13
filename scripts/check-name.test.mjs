// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { countOccurrences, overBaseline } from "./check-name.mjs";

const BRAND = `export const brand = Object.freeze({ slug: "starches", npmScope: "@starches" });\n`;

function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), "name-"));
  const write = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  write("packages/contracts/src/brand.ts", BRAND);
  for (const [path, text] of Object.entries(files)) write(path, text);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["add", "-A"], { cwd: dir });
  return { dir, write, add: () => execFileSync("git", ["add", "-A"], { cwd: dir }) };
}

describe("countOccurrences", () => {
  it("counts the name case-insensitively and ignores package references and exempt files", () => {
    const { dir } = repo({
      "assets/a.ts": 'const a = "starches"; // Starches\n',
      "assets/b.ts": "import { x } from '@starches/contracts';\n",
      "assets/c.ts": "import '@starches/components/treegrid';\n",
      "assets/d.test.ts": "vi.mock('@starches/core/page', () => ({}));\n",
      "package.json": '{ "name": "@starches/foo", "dependencies": { "@starches/bar": "1" } }\n',
      "hugo.toml": 'target = "assets/@starches/map"\n',
      "package-lock.json": '"starches"\n',
      "LICENSE": "starches\n",
      ".claude/note.md": "starches\n",
    });
    expect(countOccurrences(dir)).toEqual({ "assets/a.ts": 2 });
  });

  it("ignores untracked files", () => {
    const { dir, write } = repo({});
    write("assets/new.ts", 'const x = "starches";\n');
    expect(countOccurrences(dir)).toEqual({});
  });
});

describe("overBaseline", () => {
  it("names a new file using the name, with baseline 0", () => {
    const { dir, write, add } = repo({ "assets/old.ts": 'const a = "starches";\n' });
    const baseline = countOccurrences(dir);
    expect(baseline).toEqual({ "assets/old.ts": 1 });
    expect(overBaseline(countOccurrences(dir), baseline)).toEqual([]);

    write("assets/new.ts", 'const x = "starches";\n');
    add();
    expect(overBaseline(countOccurrences(dir), baseline)).toEqual([{ path: "assets/new.ts", baseline: 0, now: 1 }]);
  });

  it("flags an increase in an existing file, and allows a decrease", () => {
    const { dir, write, add } = repo({ "assets/old.ts": 'a("starches"); b("starches");\n' });
    const baseline = countOccurrences(dir);
    write("assets/old.ts", 'a("starches"); b("starches"); c("starches");\n');
    add();
    expect(overBaseline(countOccurrences(dir), baseline)).toEqual([{ path: "assets/old.ts", baseline: 2, now: 3 }]);
    write("assets/old.ts", 'a("starches");\n');
    add();
    expect(overBaseline(countOccurrences(dir), baseline)).toEqual([]);
  });
});

describe("--update-baseline", () => {
  it("lowers a file's count after an occurrence is removed", () => {
    const { dir, write, add } = repo({ "assets/old.ts": 'a("starches"); b("starches");\n' });
    const script = join(import.meta.dirname, "check-name.mjs");
    // The CLI resolves its root from its own location, so run a copy placed inside the temp repo.
    mkdirSync(join(dir, "scripts"));
    for (const file of ["check-name.mjs", "name-patterns.mjs"]) {
      writeFileSync(join(dir, "scripts", file), readFileSync(join(dirname(script), file)));
    }
    add();
    const run = (...args) => execFileSync("node", ["scripts/check-name.mjs", ...args], { cwd: dir, encoding: "utf8" });
    run("--update-baseline");
    const baselinePath = join(dir, "scripts/name-baseline.json");
    expect(JSON.parse(readFileSync(baselinePath, "utf8"))["assets/old.ts"]).toBe(2);

    write("assets/old.ts", 'a("starches");\n');
    add();
    run("--update-baseline");
    expect(JSON.parse(readFileSync(baselinePath, "utf8"))["assets/old.ts"]).toBe(1);
  });

  it("makes the CLI exit 1 naming a new file", () => {
    const { dir, write, add } = repo({});
    for (const file of ["check-name.mjs", "name-patterns.mjs"]) {
      mkdirSync(join(dir, "scripts"), { recursive: true });
      writeFileSync(join(dir, "scripts", file), readFileSync(join(import.meta.dirname, file)));
    }
    writeFileSync(join(dir, "scripts/name-baseline.json"), "{}\n");
    add();
    execFileSync("node", ["scripts/check-name.mjs"], { cwd: dir });
    write("assets/x.ts", 'const x = "starches";\n');
    add();
    let stderr = "";
    try {
      execFileSync("node", ["scripts/check-name.mjs"], { cwd: dir, stdio: "pipe" });
    } catch (error) {
      stderr = error.stderr.toString();
      expect(error.status).toBe(1);
    }
    expect(stderr).toContain("assets/x.ts");
  });
});
