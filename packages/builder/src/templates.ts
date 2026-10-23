import Handlebars from 'handlebars';
import fs from "fs";
import { registerHandlebarsHelpers } from "./utils";

/** Strip whitespace and lowercase, so "Heritage Place" and "HeritagePlace" compare equal. */
export function normalizeGraphName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

/** Compiles each index template in prebuild/indexTemplates/ once, on first use. */
export class TemplateManager {
  private compiled: {[file: string]: HandlebarsTemplateDelegate<any>} = {};

  initialize() {
    registerHandlebarsHelpers();
    this.compiled = {};
  }

  getTemplate(file: string): HandlebarsTemplateDelegate<any> {
    this.compiled[file] ??= Handlebars.compile(fs.readFileSync(`prebuild/indexTemplates/${file}`, { encoding: "utf8" }));
    return this.compiled[file];
  }
}
