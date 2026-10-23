declare module '@esri/maplibre-arcgis' {
  import { Map as MLMap } from 'maplibre-gl';

  export class VectorTileLayer {
    static fromUrl(url: string): Promise<VectorTileLayer>;
    sources: Record<string, unknown>;
    layers: unknown[];
    setSourceId(oldId: string, newId: string): void;
    addSourcesTo(map: MLMap): void;
    addSourcesAndLayersTo(map: MLMap): void;
  }
}
