// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { badTags } from "./check-next-tags.mjs";

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "tags-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "base");
  git("update-ref", "refs/remotes/origin/master", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "next work");
  return { dir, git };
}

describe("badTags", () => {
  it("is empty with no tags, and allows v3.0.0-next.N", () => {
    const { dir, git } = repo();
    expect(badTags(dir)).toEqual([]);
    git("tag", "v3.0.0-next.1");
    expect(badTags(dir)).toEqual([]);
  });

  it("names tags that do not match, on commits after master", () => {
    const { dir, git } = repo();
    git("tag", "vtest-bad");
    git("tag", "v3.0.0-next.1");
    expect(badTags(dir)).toEqual(["vtest-bad"]);
  });

  it("ignores tags on commits already on master", () => {
    const { dir, git } = repo();
    git("tag", "v2.0.0-alpha.1", "origin/master");
    expect(badTags(dir)).toEqual([]);
  });
});
