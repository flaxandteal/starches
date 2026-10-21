# cli

The installable command. Its name comes from `brand.cliName`; `scripts/sync-bin.mjs` writes it into `package.json` `bin` on build, and a test checks they agree.

```sh
npm run build -w packages/cli
npm test -w packages/cli
```

- `init` sets up the project folder and never overwrites a file.
- `build` runs the builder's `etl` per source and `index`, then bundles the UI.
- `template init <model>` and `template convert <file>` wrap the template scaffolder and converter.

The builder is run through its bin. Set `<SLUG>_BUILDER_BIN` (the brand slug in capitals) to use a different one, as the tests do.
