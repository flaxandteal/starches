import { createRelations } from '@starches/ros-madair';
import { getSiteInstance } from './managers';
import { readConfigBlock } from './config-block';
import { normaliseConfig } from './generated/config-runtime.js';

// Loaded only on sites that set ros_madair, ahead of the page script.
const instance = getSiteInstance();
const options = normaliseConfig(readConfigBlock() ?? {}).config.relations;

instance.provide('relations', options && createRelations({
  wasmModule: options.wasmModule,
  indexBaseUrl: options.indexBaseUrl,
  rdfBaseUri: options.rdfBaseUri,
  // The asset page supplies the sink; graph-detail never does, so its discoveries are dropped.
  onMetaDiscovered: (resources) => {
    instance.get<(r: typeof resources) => void>('relationsMetaSink').then((sink) => sink(resources));
  },
}));
