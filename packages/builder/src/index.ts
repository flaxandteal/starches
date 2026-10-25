#!/usr/bin/env node

import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { precompileTemplates } from './precompile-templates.ts';
import { cli_index, cli_etl, cli_build_ros_madair } from './cli/index.ts';
import { init } from './init.ts';
import { createRequire } from 'module';
import { version as alizarinVersion, setBackend, setNapiModule, getBackend } from 'alizarin/inline';

// Version injected at build time by tsup
declare const __STARCHES_BUILDER_VERSION__: string;
export const version: string = __STARCHES_BUILDER_VERSION__;

// Global error handlers to ensure stack traces are always printed
process.on('uncaughtException', (error) => {
  console.error('\nUncaught Exception:');
  console.error(error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, _promise) => {
  console.error('\nUnhandled Promise Rejection:');
  console.error(reason);
  process.exit(1);
});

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

yargs(hideBin(process.argv))
  .middleware(() => {
    console.log(`starches-builder v${version} (alizarin v${alizarinVersion}, backend: ${getBackend()})\n`);
  }, true)
  .command("init", "initialize a new starches-builder project", function (yargs) {
    return yargs
      .option("dir", {
        default: ".",
        description: "target directory for initialization (defaults to current directory)",
        demandOption: false
      })
  }, async (argv) => {
    await init(argv.dir as string);
  })
  .command(["index", "$0"], "build Alizarin-compatible JSON files into indexes", function (yargs) {
    return yargs
      .option("definitions", {
        default: "./prebuild",
        description: "location of definitions (usu. under ./prebuild/)",
        demandOption: true
      })
      .option("preindex", {
        default: "./prebuild/preindex",
        description: "location of pre-index output (created by individual starches-builder preindex runs)",
        demandOption: true
      })
      .option("site", {
        default: "./public",
        description: "output directory for the site (usu. public or docs)",
        demandOption: true
      })
      .option("include-private", {
        description: "include private (non-public) nodegroups and entries",
        type: "boolean",
        default: false
      })
      .option("minify", {
        description: "output individual JSONs without unnecessary whitespace",
        type: "boolean",
        default: false
      })
      .option("allow-missing-ids", {
        description: "index records that have no resourceinstanceid instead of failing (also settable as allowMissingIds in prebuild.json)",
        type: "boolean",
        default: false
      })
      .option("strict-outputs", {
        description: "fail if the built output does not match the output contracts (otherwise only warn)",
        type: "boolean",
        default: false
      })
  }, async (argv) => {
    await cli_index(argv.definitions as string, argv.preindex as string, argv.site as string, argv.includePrivate as boolean, argv.minify as boolean, argv.strictOutputs as boolean, argv.allowMissingIds as boolean);
  })
  .command(["etl"], "build Alizarin-compatible JSON from Arches data", function (yargs) {
    return yargs
      .option("file", {
        description: "file to load preindex data from",
        demandOption: true
      })
      .option("prefix", {
        description: "prefix to use for this preindex set",
        demandOption: true
      })
      .option("include-private", {
        description: "include private (non-public) nodegroups and entries",
      })
      .option("tui", {
        description: "enable split-view TUI with progress bars",
        type: "boolean",
        default: false
      })
      .option("lazy", {
        description: "use lazy tile loading (default: false for ETL where tiles are in the JSON)",
        type: "boolean",
        default: false
      })
      .option("summary", {
        description: "print timing summary at the end of the run",
        type: "boolean",
        default: false
      })
      .option("verbose", {
        alias: 'v',
        description: "print per-resource warnings during ETL",
        type: "boolean",
        default: false
      })
      .option("minify", {
        description: "output individual JSONs without unnecessary whitespace",
        type: "boolean",
        default: false
      })
      .option("build-ros-madair", {
        description: "build a Rós Madair SPARQL index from the filtered business data",
        type: "boolean",
        default: false
      })
      .option("ros-madair-bin", {
        description: "path to the build_from_prebuild binary (default: search PATH)",
        type: "string",
        default: "build_from_prebuild"
      })
      .option("ros-madair-output", {
        description: "output directory for the Rós Madair index",
        type: "string",
        default: "docs/static/ros-madair"
      })
      .option("site", {
        description: "output directory for the site; business data goes under <site>/definitions (give index the same one)",
        type: "string",
        default: "docs"
      })
  }, async (argv) => {
    await cli_etl(argv.file as string, argv.prefix as string, argv.includePrivate as boolean, argv.tui as boolean, argv.lazy as boolean, argv.summary as boolean, argv.verbose as boolean, argv.minify as boolean, argv.buildRosMadair as boolean, argv.rosMadairBin as string, argv.rosMadairOutput as string, argv.site as string);
  })
  .command("build-ros-madair", "build Rós Madair SPARQL index from a prebuild-layout directory", function (yargs) {
    return yargs
      .option("prebuild-dir", {
        description: "prebuild-layout directory (graphs/, business_data/, reference_data/)",
        type: "string",
        default: "docs/definitions"
      })
      .option("output", {
        description: "output directory for the Rós Madair index",
        type: "string",
        default: "docs/static/ros-madair"
      })
      .option("bin", {
        description: "path to the ros-madair-build binary",
        type: "string",
        default: "ros-madair-build"
      })
      .option("base-uri", {
        description: "RDF base URI for the index (must match hugo.yaml ros_madair.rdf_base_uri)",
        type: "string",
        default: "https://example.org/"
      })
  }, async (argv) => {
    await cli_build_ros_madair(argv.prebuildDir as string, argv.output as string, argv.bin as string, argv.baseUri as string);
  })
  .command("precompileTemplates", "precompile Handlebars templates for faster client-side rendering", function (yargs) {
    return yargs
      .option("config", {
        description: "template config file",
        type: "string"
      })
      .option("out-file", {
        description: "file to write, instead of the config's outputDir and outputFile",
        type: "string"
      })
  }, async (argv) => {
    await precompileTemplates({ config: argv.config as string | undefined, outFile: argv.outFile as string | undefined });
  })
  .help()
  .fail((msg, err, yargs) => {
    if (err) {
      throw err;
    }
    console.error(msg);
    yargs.showHelp();
    process.exit(1);
  })
  .parseAsync()
