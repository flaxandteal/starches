import type { Map as MLMap, StyleImageInterface } from 'maplibre-gl';

const PULSE_MS = 1500;

/** Whether the visitor asks for less motion. MapLibre's `flyTo` and `easeTo` already jump under it, so only our own animation asks. */
export function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** A ring that grows and fades around the selected marker. MapLibre calls `render` only while a visible layer uses the image. */
export function pulseImage(map: MLMap, color: string, size = 64): StyleImageInterface {
  let context: CanvasRenderingContext2D;
  return {
    width: size,
    height: size,
    data: new Uint8Array(size * size * 4),
    onAdd() {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      context = canvas.getContext('2d', { willReadFrequently: true })!;
    },
    render() {
      const t = (performance.now() % PULSE_MS) / PULSE_MS;
      context.clearRect(0, 0, size, size);
      context.beginPath();
      context.arc(size / 2, size / 2, (size / 2 - 2) * (0.3 + 0.7 * t), 0, Math.PI * 2);
      context.strokeStyle = color;
      context.lineWidth = 3;
      context.globalAlpha = 1 - t;
      context.stroke();
      this.data = context.getImageData(0, 0, size, size).data;
      map.triggerRepaint();
      return true;
    },
  };
}
