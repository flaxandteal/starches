#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { brand } from "@starches/contracts";
import { pickAdapter } from "./adapter.js";
import { build } from "./build.js";
import { init, whatToUpdate } from "./init.js";
import { templateConvert, templateInit } from "./template.js";

const usage = `Usage: ${brand.cliName} <command> [options]

Commands:
  init [--link <checkout>] [--yes] [--no-install]
                                set up ${brand.projectFolder}/, site.yaml, the site libraries and the Hugo mounts
                                in this site (never overwrites; asks before editing a Hugo config it did not write)
  build [--out <dir>] [--include-private]
                                run the builder, then bundle the UI
  template init <model>         write ${brand.projectFolder}/pages/<model>.md
  template convert <file> [--model <name>]
                                convert an old template to Markdown

Options:
  --dir <dir>                   the site directory (default: .)
  --adapter <name>              the site generator adapter (default: picked from the site)
  -h, --help                    show this help
`;

async function ask(question: string): Promise<boolean> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await prompt.question(question)).trim());
  } finally {
    prompt.close();
  }
}

function fail(message: string): never {
  console.error(`${message}\n\n${usage}`);
  process.exit(1);
}

async function main(argv: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        dir: { type: "string", default: "." },
        out: { type: "string", default: "public" },
        adapter: { type: "string" },
        model: { type: "string" },
        "include-private": { type: "boolean", default: false },
        link: { type: "string" },
        yes: { type: "boolean", short: "y", default: false },
        "no-install": { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    fail((error as Error).message);
  }
  const { values, positionals } = parsed;
  const [command, sub, arg] = positionals;
  if (values.help) {
    console.log(usage);
    return;
  }

  let adapter;
  try {
    adapter = pickAdapter(values.dir, values.adapter);
  } catch (error) {
    fail((error as Error).message);
  }

  if (command === "init") {
    console.log(`Site generator: ${adapter.name}${values.adapter ? " (from --adapter)" : ""}`);
    const { created, kept, edited, notes } = await init(values.dir, adapter, {
      yes: values.yes,
      install: !values["no-install"],
      link: values.link,
      ask: process.stdin.isTTY ? ask : undefined,
    });
    for (const file of created) console.log(`created ${file}`);
    for (const file of edited) console.log(`edited  ${file}`);
    for (const file of kept) console.log(`kept    ${file}`);
    for (const note of notes) console.log(note);
    console.log("\nWhat to update:");
    for (const [i, update] of whatToUpdate(values.dir).entries()) console.log(`${i + 1}. ${update}`);
  } else if (command === "build") {
    await build({
      siteDir: values.dir,
      out: values.out,
      includePrivate: values["include-private"],
      adapter,
    });
  } else if (command === "template" && sub === "init" && arg) {
    const { path, created } = templateInit(values.dir, arg);
    console.log(`${created ? "created" : "kept   "} ${path}`);
  } else if (command === "template" && sub === "convert" && arg) {
    const { path, report } = templateConvert(arg, values.model);
    console.log(
      `wrote ${path}\nconverted ${report.converted} field lines, ${report.todo.length} to convert by hand`,
    );
    for (const todo of report.todo)
      console.log(`  line ${todo.line}: ${todo.reason}`);
  } else if (command && adapter.commands && Object.hasOwn(adapter.commands, command)) {
    await adapter.commands[command](positionals.slice(1), values.dir);
  } else {
    fail(
      command
        ? `Unknown command: ${positionals.join(" ")}`
        : "No command given",
    );
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
