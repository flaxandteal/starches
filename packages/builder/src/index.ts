#!/usr/bin/env node

import { parseArgs } from 'node:util';
import { brand } from '@starches/contracts';
import { cli_index } from './cli/index.ts';
import { etl } from './etl.ts';
import { buildRosMadairIndex } from './ros-madair.ts';
import { init } from './init.ts';
import { createRequire } from 'module';
import { version as alizarinVersion, setBackend, setNapiModule, getBackend } from 'alizarin/inline';

// Version injected at build time by tsup
declare const __STARCHES_BUILDER_VERSION__: string;
export const version: string = __STARCHES_BUILDER_VERSION__;

// WASM is the default: NAPI ignores tile filters and conditional permissions.
// ALIZARIN_BACKEND=napi still selects it (the module is loaded here because
// alizarin's bundled dist may not resolve @alizarin/napi from this package).
if (process.env.ALIZARIN_BACKEND?.toLowerCase() === 'napi') {
  console.warn('Warning: the NAPI backend ignores tile filters and conditional permissions, so search text can be far too long and withheld values can reach public records. Use the default WASM backend.');
  setNapiModule(createRequire(import.meta.url)('@alizarin/napi'));
  setBackend('napi');
} else {
  setBackend('wasm');
}

interface Option {
  type: 'string' | 'boolean';
  description: string;
  default?: string | boolean;
  short?: string;
  required?: boolean;
}

interface Command {
  description: string;
  options: Record<string, Option>;
  run(values: Record<string, any>): Promise<void>;
}

const includePrivate: Option = { type: 'boolean', default: false, description: 'include private (non-public) nodegroups and entries' };
const minify: Option = { type: 'boolean', default: false, description: 'output individual JSONs without unnecessary whitespace' };
const rosMadairOutput: Option = { type: 'string', default: 'docs/static/ros-madair', description: 'output directory for the Rós Madair index' };

const commands: Record<string, Command> = {
  init: {
    description: 'initialize a new starches-builder project',
    options: {
      dir: { type: 'string', default: '.', description: 'target directory for initialization (defaults to current directory)' },
    },
    run: (v) => init(v.dir),
  },
  index: {
    description: 'build Alizarin-compatible JSON files into indexes (the default command)',
    options: {
      definitions: { type: 'string', default: './prebuild', description: 'location of definitions (usu. under ./prebuild/)' },
      preindex: { type: 'string', default: './prebuild/preindex', description: 'location of pre-index output (created by individual starches-builder preindex runs)' },
      site: { type: 'string', default: './public', description: 'output directory for the site (usu. public or docs)' },
      'include-private': includePrivate,
      minify,
      'allow-missing-ids': { type: 'boolean', default: false, description: 'index records that have no resourceinstanceid instead of failing (also settable as allowMissingIds in the site config)' },
      'strict-outputs': { type: 'boolean', default: false, description: 'fail if the built output does not match the output contracts (otherwise only warn)' },
    },
    run: (v) => cli_index(v.definitions, v.preindex, v.site, v['include-private'], v.minify, v['strict-outputs'], v['allow-missing-ids']),
  },
  etl: {
    description: 'build Alizarin-compatible JSON from Arches data',
    options: {
      file: { type: 'string', required: true, description: 'file to load preindex data from' },
      prefix: { type: 'string', required: true, description: 'prefix to use for this preindex set' },
      'include-private': includePrivate,
      tui: { type: 'boolean', default: false, description: 'show a progress line for each stage' },
      lazy: { type: 'boolean', default: false, description: 'use lazy tile loading (default: false for ETL where tiles are in the JSON)' },
      summary: { type: 'boolean', default: false, description: 'print timing summary at the end of the run' },
      verbose: { type: 'boolean', short: 'v', default: false, description: 'print per-resource warnings during ETL' },
      minify,
      'build-ros-madair': { type: 'boolean', default: false, description: 'build a Rós Madair SPARQL index from the filtered business data' },
      'ros-madair-bin': { type: 'string', default: 'build_from_prebuild', description: 'path to the build_from_prebuild binary (default: search PATH)' },
      'ros-madair-output': rosMadairOutput,
      site: { type: 'string', default: 'docs', description: 'output directory for the site; business data goes under <site>/definitions (give index the same one)' },
    },
    run: (v) => etl(v.file, v.prefix, v['include-private'], v.tui, v.lazy, v.summary, v.verbose, v.minify, v['build-ros-madair'], v['ros-madair-bin'], v['ros-madair-output'], v.site),
  },
  'build-ros-madair': {
    description: 'build Rós Madair SPARQL index from a prebuild-layout directory',
    options: {
      'prebuild-dir': { type: 'string', default: 'docs/definitions', description: 'prebuild-layout directory (graphs/, business_data/, reference_data/)' },
      output: rosMadairOutput,
      bin: { type: 'string', default: 'ros-madair-build', description: 'path to the ros-madair-build binary' },
      'base-uri': { type: 'string', default: 'https://example.org/', description: 'RDF base URI for the index (must match hugo.yaml ros_madair.rdf_base_uri)' },
    },
    run: (v) => buildRosMadairIndex({ prebuildDir: v['prebuild-dir'], outputDir: v.output, bin: v.bin, baseUri: v['base-uri'] }),
  },
  precompileTemplates: {
    description: '',
    options: {},
    run: async () => {
      throw new Error('precompileTemplates is retired: templates are no longer precompiled. Remove the step from your build.');
    },
  },
};

function usage(): string {
  const lines = [`Usage: ${brand.cliName}-builder <command> [options]`, '', 'Commands:', ''];
  for (const [name, { description, options }] of Object.entries(commands)) {
    if (!description) continue;
    lines.push(`${name}  ${description}`);
    for (const [flag, { description, default: fallback, required }] of Object.entries(options)) {
      const note = required ? ' [required]' : fallback === undefined ? '' : ` [default: ${JSON.stringify(fallback)}]`;
      lines.push(`  --${flag}  ${description}${note}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function fail(message: string): never {
  console.error(`${message}\n\n${usage()}`);
  process.exit(1);
}

async function main(args: string[]) {
  if (args[0] === '--version') {
    console.log(version);
    return;
  }
  const name = args[0] && !args[0].startsWith('-') ? args[0] : 'index';
  const command = commands[name];
  if (!command) fail(`Unknown command: ${name}`);

  let values: Record<string, any>;
  try {
    ({ values } = parseArgs({
      args: name === args[0] ? args.slice(1) : args,
      options: { ...command.options, help: { type: 'boolean', short: 'h', default: false } },
      allowNegative: true,
    }));
  } catch (error) {
    fail((error as Error).message);
  }
  if (values.help) {
    console.log(usage());
    return;
  }
  for (const [flag, { required }] of Object.entries(command.options)) {
    if (required && values[flag] === undefined) fail(`Missing required argument: ${flag}`);
  }

  console.log(`starches-builder v${version} (alizarin v${alizarinVersion}, backend: ${getBackend()})\n`);
  await command.run(values);
}

await main(process.argv.slice(2));
