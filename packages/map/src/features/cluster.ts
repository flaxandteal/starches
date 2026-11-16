import type { GeoJSONSource, Map as MLMap, MapGeoJSONFeature, MapSourceDataEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type { MapFeature } from './feature.js';
import type { MapPaint } from '../layers/paint.js';

export const CLUSTER_SOURCE = 'assets-clustered';
export const CLUSTER_LAYER = 'clusters';
export const CLUSTER_COUNT_LAYER = 'cluster-count';
const COUNT_IMAGE = 'cluster-count-';

/** What the map page reads to draw the asset points from a clustered source. */
export interface ClusterService {
  radius: number;
  maxZoom: number;
}

/** Groups nearby asset points into counted circles; the map page adds the layers through `addClusterLayers`. */
export const clusterFeature: MapFeature = {
  name: 'cluster',
  setup({ instance, options }) {
    instance.provide('cluster', {
      radius: (options.radius as number | undefined) ?? 50,
      maxZoom: (options.maxZoom as number | undefined) ?? 14,
    } satisfies ClusterService);
  }
};

/** The count as an image: a style without glyphs (any raster basemap) cannot draw text. */
function countImage(text: string, color: string) {
  const ratio = window.devicePixelRatio || 1;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const font = `600 ${12 * ratio}px sans-serif`;
  context.font = font;
  canvas.width = Math.ceil(context.measureText(text).width) + 2 * ratio;
  canvas.height = 16 * ratio;
  // Resizing the canvas resets its state.
  context.font = font;
  context.fillStyle = color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  return { image: context.getImageData(0, 0, canvas.width, canvas.height), ratio };
}

/** Eases the map to the zoom where `cluster` splits. */
export async function expandCluster(map: MLMap, cluster: MapGeoJSONFeature) {
  const zoom = await map.getSource<GeoJSONSource>(CLUSTER_SOURCE)!.getClusterExpansionZoom(cluster.properties.cluster_id);
  map.easeTo({ center: (cluster.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
}

/** Adds the clustered source, fed with the points written to `assets`, and the circle and count layers over it. */
export function addClusterLayers(map: MLMap, cluster: ClusterService, paint: MapPaint) {
  map.addSource(CLUSTER_SOURCE, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterRadius: cluster.radius,
    clusterMaxZoom: cluster.maxZoom,
  });
  // A clustered source keeps only points, so `assets` keeps the polygons and its points are copied here.
  map.on('sourcedata', async (e: MapSourceDataEvent) => {
    if (e.sourceId !== 'assets' || e.sourceDataType !== 'content') return;
    const data = await map.getSource<GeoJSONSource>('assets')!.getData() as FeatureCollection;
    const points = data.features.filter((f) => f.geometry?.type === 'Point' || f.geometry?.type === 'MultiPoint');
    map.getSource<GeoJSONSource>(CLUSTER_SOURCE)?.setData({ type: 'FeatureCollection', features: points });
  });
  map.addLayer({
    id: CLUSTER_LAYER,
    type: 'circle',
    source: CLUSTER_SOURCE,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': paint.clusterCircleColor,
      'circle-radius': paint.clusterCircleRadius,
      'circle-stroke-width': paint.clusterStrokeWidth,
      'circle-stroke-color': paint.clusterStrokeColor,
    },
  });
  map.addLayer({
    id: CLUSTER_COUNT_LAYER,
    type: 'symbol',
    source: CLUSTER_SOURCE,
    filter: ['has', 'point_count'],
    layout: {
      'icon-image': ['concat', COUNT_IMAGE, ['get', 'point_count_abbreviated']],
      'icon-allow-overlap': true,
    },
  });
  map.on('styleimagemissing', ({ id }) => {
    if (!id.startsWith(COUNT_IMAGE) || map.hasImage(id)) return;
    const { image, ratio } = countImage(id.slice(COUNT_IMAGE.length), paint.clusterTextColor);
    map.addImage(id, image, { pixelRatio: ratio });
  });
  map.on('click', CLUSTER_LAYER, (e) => {
    if (e.features?.[0]) void expandCluster(map, e.features[0]);
  });
  map.on('mouseenter', CLUSTER_LAYER, () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', CLUSTER_LAYER, () => { map.getCanvas().style.cursor = ''; });
}
