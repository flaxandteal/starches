import Handlebars from 'handlebars';
import fs from "fs";
import { registerHandlebarsHelpers } from "./utils";
import type { PrebuildConfiguration } from "./types";

/** Strip whitespace and lowercase, so "Heritage Place" and "HeritagePlace" compare equal. */
export function normalizeGraphName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

export class TemplateManager {
  config?: PrebuildConfiguration;
  templates: {[key: string]: HandlebarsTemplateDelegate<any>} = {};
  private normalizedTemplateKeys: {[normalized: string]: string} = {};
  // Cache for per-graph template overrides (keyed by graphId)
  private graphTemplateCache: {[graphId: string]: HandlebarsTemplateDelegate<any>} = {};

  async initialize(config: PrebuildConfiguration) {
    this.config = config;
    registerHandlebarsHelpers();
    const templates = await Promise.all(Object.entries(config.indexTemplates).map(
      async ([mdl, file]: [string, string]): Promise<[string, HandlebarsTemplateDelegate<any>]> => {
        const template = await fs.promises.readFile(`prebuild/indexTemplates/${file}`, { encoding: "utf8" })
        return [
          mdl,
          Handlebars.compile(template)
        ];
      }
    ));
    this.templates = Object.fromEntries(templates);
    this.normalizedTemplateKeys = Object.fromEntries(
      Object.keys(this.templates).map(k => [normalizeGraphName(k), k])
    );
  }

  getTemplate(modelType: string): HandlebarsTemplateDelegate<any> | undefined {
    const key = this.templates[modelType] ? modelType : this.normalizedTemplateKeys[normalizeGraphName(modelType)];
    return (key ? this.templates[key] : undefined) || this.templates["_unknown"];
  }

  getTemplateForGraph(graphId: string, modelType: string): HandlebarsTemplateDelegate<any> | undefined {
    const overrideFile = this.config?.graphSettings?.[graphId]?.indexTemplate;
    if (!overrideFile) {
      return this.getTemplate(modelType);
    }
    if (!this.graphTemplateCache[graphId]) {
      const templateSource = fs.readFileSync(`prebuild/indexTemplates/${overrideFile}`, { encoding: "utf8" });
      this.graphTemplateCache[graphId] = Handlebars.compile(templateSource);
    }
    return this.graphTemplateCache[graphId];
  }
}
