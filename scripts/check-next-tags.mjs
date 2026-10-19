// Fails if a tag on a commit that is not on master is not a v3.0.0-next.N tag.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ALLOWED = /^v3\.0\.0-next\.\d+$/;

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

export function badTags(cwd = ".") {
  const commits = git(cwd, "rev-list", "origin/master..HEAD").split("\n").filter(Boolean);
  const bad = [];
  for (const commit of commits) {
    const tags = git(cwd, "tag", "--points-at", commit).split("\n").filter(Boolean);
    for (const tag of tags) {
      if (!ALLOWED.test(tag)) bad.push(tag);
    }
  }
  return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bad = badTags();
  if (bad.length === 0) {
    console.log("ok");
  } else {
    console.error(`Tags not allowed on the next line (only v3.0.0-next.N):\n${bad.join("\n")}`);
    process.exit(1);
  }
}
