import { siteInstance } from '@starches/core';
import { mapRegistry } from '@starches/map';

// The how-to's worked example: a layer marking where the map started, and a toolbar button that shows and hides it.
mapRegistry(siteInstance()).extend('map-feature', {
  name: 'centreMarker',
  setup({ map, options, addButton }) {
    const id = 'centre-marker';
    const color = typeof options.color === 'string' ? options.color : '#d4351c';
    map.addSource(id, { type: 'geojson', data: { type: 'Point', coordinates: map.getCenter().toArray() } });
    map.addLayer({ id, type: 'circle', source: id, paint: { 'circle-radius': 8, 'circle-color': color } });
    let shown = true;
    const button = addButton({
      label: 'Show start point',
      icon: 'fa fa-crosshairs',
      pressed: true,
      onClick() {
        shown = !shown;
        map.setLayoutProperty(id, 'visibility', shown ? 'visible' : 'none');
        button.setPressed(shown);
      },
    });
    return () => {
      map.removeLayer(id);
      map.removeSource(id);
    };
  },
});
