import fs from "fs";
import path from "path";
import { brand } from "@starches/contracts";
import { indexGraph, parse, plan } from "@starches/templates";
import type { GraphJson } from "@starches/templates";

interface CompileInput {
  /** Resource model graph files, as `prebuild/graphs/resource_models/*.json` holds them. */
  graphs: { graph: GraphJson[] }[];
  outputDir: string;
  siteDir?: string;
}

/** Compiles `<projectFolder>/pages/<graph slug>.md` into `page-plans/<graphid>.json`; throws every template error with its file and line. */
export async function compilePagePlans({ graphs, outputDir, siteDir = "." }: CompileInput): Promise<{ written: string[]; warnings: string[] }> {
  const pagesDir = path.join(siteDir, brand.projectFolder, "pages");
  const written: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  for (const graphFile of graphs) {
    const graph = graphFile.graph[0];
    const slug = (graph as { slug?: string }).slug ?? indexGraph(graph).name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const file = path.join(pagesDir, `${slug}.md`);
    if (!fs.existsSync(file)) continue;
    if (fs.existsSync(path.join(pagesDir, `${slug}.html`))) {
      console.log(`${slug}.html takes precedence over ${file}; not compiling the template`);
      continue;
    }

    const { page, errors: parseErrors } = parse(fs.readFileSync(file, "utf8"));
    const result = plan(page, graphFile);
    for (const { line, message } of [...parseErrors, ...result.errors]) errors.push(`${file}:${line}: ${message}`);
    for (const { line, message } of result.warnings) warnings.push(`${file}${line ? `:${line}` : ""}: ${message}`);
    if (parseErrors.length > 0 || result.errors.length > 0) continue;

    const target = path.join(outputDir, "page-plans", `${graph.graphid}.json`);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, JSON.stringify(result.plan));
    written.push(graph.graphid);
  }

  if (errors.length > 0) throw new Error(`Page templates have errors:\n${errors.join("\n")}`);
  return { written, warnings };
}
