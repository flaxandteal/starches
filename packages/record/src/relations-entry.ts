import { createRelations } from '@starches/ros-madair';
import { getConfig, getSiteInstance } from '@starches/core/page';

// Loaded only on sites that set ros_madair, ahead of the page script. The config arrives on DOMContentLoaded, so the provider follows it rather than holding up the page's other modules.
const instance = getSiteInstance();

void getConfig().then((config) => {
  const options = config.relations;
  instance.provide('relations', options && createRelations({
    wasmModule: options.wasmModule,
    indexBaseUrl: options.indexBaseUrl,
    rdfBaseUri: options.rdfBaseUri,
    // The asset page supplies the sink; graph-detail never does, so its discoveries are dropped.
    onMetaDiscovered: (resources) => {
      instance.get<(r: typeof resources) => void>('relationsMetaSink').then((sink) => sink(resources));
    },
  }));
});
