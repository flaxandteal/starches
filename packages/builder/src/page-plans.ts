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
  /** `pages` from site config: the template folder, relative to the site. */
  pages?: string;
}

/** Compiles `<pages>/<graph slug>.md` (default `<projectFolder>/pages`) into `page-plans/<graphid>.json`; throws every template error with its file and line, and warns for each model with no page. */
export async function compilePagePlans({ graphs, outputDir, siteDir = ".", pages = path.join(brand.projectFolder, "pages") }: CompileInput): Promise<{ written: string[]; warnings: string[] }> {
  const pagesDir = path.join(siteDir, pages);
  const written: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const missing = new Map<string, string>();

  for (const graphFile of graphs) {
    const graph = graphFile.graph[0];
    const slug = (graph as { slug?: string }).slug ?? indexGraph(graph).name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const file = path.join(pagesDir, `${slug}.md`);
    if (!fs.existsSync(file)) {
      missing.set(graph.graphid, `${indexGraph(graph).name}: no page template at ${file}, so its asset pages show only the title and a notice`);
      continue;
    }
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

  // Several graph files can share one graph id, and any one of them having a page is enough.
  for (const [graphid, warning] of missing) if (!written.includes(graphid)) warnings.push(warning);
  if (errors.length > 0) throw new Error(`Page templates have errors:\n${errors.join("\n")}`);
  return { written, warnings };
}
