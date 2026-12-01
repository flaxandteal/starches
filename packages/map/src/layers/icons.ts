import type { Map as MLMap } from 'maplibre-gl';
import { MARKER_WIDTH, MARKER_HEIGHT, getMarkerSvg, svgToImage } from './marker-image.js';
import { iconSvgBundle } from './icons-svg-bundle.js';
import { defaultPaint, type MapPaint } from './paint.js';

// Material Symbols from https://fonts.google.com/icons (Apache 2.0).
export interface CategoryIconConfig {
  icon: string;       // Material Icon name
  color?: string;     // Optional default color
}

export interface IconConfig {
  categories: Record<string, CategoryIconConfig>;
  defaultIcon: string;
  defaultColor: string;
  /** Pin and icon colours from the design tokens; not read from config. */
  paint: Pick<MapPaint, 'markerIconColor' | 'markerSelectedColor' | 'markerSelectedIconColor'>;
}

/**
 * Default category-to-icon mapping using Material Symbols
 * These can be overridden via params.yaml
 */
export const defaultCategoryIcons: Record<string, CategoryIconConfig> = {
  // Built heritage
  'Archaeological': { icon: 'search' },
  'Burial': { icon: 'deceased' },
  'Monuments and Memorials': { icon: 'account_balance' },
  'Natural Feature': { icon: 'landscape' },
  'Parks, Gardens & Trees': { icon: 'park' },
  'Urban Area/Urban Planning': { icon: 'location_city' },
  'Built Environment Components': { icon: 'domain' },

  // Services & Administration
  'Commercial, Financial & Professional': { icon: 'business' },
  'Government administration': { icon: 'account_balance' },
  'Health and Care Services': { icon: 'local_hospital' },
  'Education, Research & Science': { icon: 'school' },
  'Law & Order': { icon: 'gavel' },
  'Immigration, Customs & Quarantine': { icon: 'luggage' },
  'Emergency Services': { icon: 'local_fire_department' },
  'Social and Community': { icon: 'groups' },

  // Industry
  'Manufacturing and Processing': { icon: 'factory' },
  'Mining and Mineral processing': { icon: 'hardware' },
  'Forestry and Timber Industry': { icon: 'forest' },
  'Farming & Pastoralism': { icon: 'agriculture' },
  'Marine and Maritime Industry': { icon: 'anchor' },
  'Utilities': { icon: 'electric_bolt' },

  // Communications & Infrastructure
  'Communications': { icon: 'cell_tower' },
  'Defence': { icon: 'shield' },

  // Transport
  'Transport - Air': { icon: 'flight' },
  'Transport - Rail': { icon: 'train' },
  'Transport - Road': { icon: 'directions_car' },
  'Transport - Water': { icon: 'directions_boat' },
  'Transport - Other': { icon: 'commute' },

  // Living & Leisure
  'Residential': { icon: 'home' },
  'Retail, Wholesale & Services': { icon: 'storefront' },
  'Recreation and Entertainment': { icon: 'theater_comedy' },
  'Religion and Worship': { icon: 'church' },

  // Exploration & Survey
  'Exploration & Survey': { icon: 'explore' },
  'Political': { icon: 'how_to_vote' },

  // Intangible heritage
  'Event, Practice, or Ritual': { icon: 'event' },
  'Skill, Craft, or Process': { icon: 'construction' },
  'Traditions and Expressions': { icon: 'celebration' },

  // Maritime/Vessel objects
  'Vessel': { icon: 'sailing' },
  'Aircraft': { icon: 'flight' },
  'Cargo and Ballast': { icon: 'inventory_2' },
  'Clothing and Personal Items': { icon: 'checkroom' },
  'Coins and Medals': { icon: 'paid' },
  'Decorative Arts and Artificial Curiosities': { icon: 'palette' },
  'Domestic': { icon: 'house' },
  'Equipment': { icon: 'handyman' },
  'Parts of the Ship': { icon: 'anchor' },
  'Samples': { icon: 'science' },
  'Ships Furniture and Fittings': { icon: 'chair' },
  'Tools and Instruments': { icon: 'build' },
  'Utensils and Accessories': { icon: 'restaurant' },
  'Weapons and Accessories': { icon: 'security' },
  'Stores and Provisions': { icon: 'inventory' },
  'Furnishings': { icon: 'weekend' },
  'Vehicles and Machines': { icon: 'precision_manufacturing' },
  'Artwork': { icon: 'brush' },
  'Natural Objects': { icon: 'eco' },
  'Archival Objects': { icon: 'folder_open' },
  'Other Objects': { icon: 'category' },
  'Ungrouped': { icon: 'place' },
};

const svgCache: Map<string, string> = new Map();

/**
 * Fetch a Material Icon SVG from Google Fonts
 * Uses the outlined style for consistency
 */
async function fetchMaterialIconSvg(iconName: string): Promise<string> {
  if (svgCache.has(iconName)) {
    return svgCache.get(iconName)!;
  }

  if (iconName in iconSvgBundle) {
    const svg = iconSvgBundle[iconName];
    svgCache.set(iconName, svg);
    return svg;
  }

  // Network fallback for custom icons not in the bundle
  const url = `https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsoutlined/${iconName}/default/24px.svg`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`Failed to fetch icon ${iconName}, using fallback`);
      return fetchMaterialIconSvg('place');
    }
    const svg = await response.text();
    svgCache.set(iconName, svg);
    return svg;
  } catch (e) {
    console.warn(`Error fetching icon ${iconName}:`, e);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="currentColor"/></svg>';
  }
}

// Marker dimensions (MapLibre default marker)
const MARKER_VIEWBOX = `0 0 ${MARKER_WIDTH} ${MARKER_HEIGHT}`;
const ICON_SIZE = 14;
const ICON_X = 6.5;  // Centered in marker head: (27/2) - (14/2)
const ICON_Y = 5;    // Centered in marker head: 12 - (14/2)

const getViewBox = (svg: string, fallback: string): string =>
  svg.match(/viewBox="([^"]+)"/)?.[1] ?? fallback;

const getSvgContent = (svg: string): string =>
  svg.replace(/<svg[^>]*>/, '').replace(/<\/svg>/, '');

const recolorSvg = (svg: string, color: string): string =>
  svg.replace(/fill="#[0-9a-fA-F]{3,6}"/g, `fill="${color}"`)
     .replace(/fill="rgb\([^)]+\)"/g, `fill="${color}"`);

/** Create a composite SVG with the Material icon inside a marker pin */
function createCompositeMarkerSvg(markerSvg: string, iconSvg: string, pinColor: string, iconColor: string): string {
  const viewBox = getViewBox(markerSvg, MARKER_VIEWBOX);
  const markerContent = getSvgContent(recolorSvg(markerSvg, pinColor));
  const iconViewBox = getViewBox(iconSvg, '0 -960 960 960');
  const iconContent = getSvgContent(iconSvg);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${MARKER_WIDTH}" height="${MARKER_HEIGHT}">
    ${markerContent}
    <svg x="${ICON_X}" y="${ICON_Y}" width="${ICON_SIZE}" height="${ICON_SIZE}" viewBox="${iconViewBox}" fill="${iconColor}">
      ${iconContent}
    </svg>
  </svg>`;
}

const FALLBACK_MARKER_NAME = 'category-fallback';
const SELECTED_SUFFIX = '-selected';

/** Create a plain marker pin without any icon inside */
function createPlainMarkerSvg(markerSvg: string, pinColor: string): string {
  const viewBox = getViewBox(markerSvg, MARKER_VIEWBOX);
  const markerContent = getSvgContent(recolorSvg(markerSvg, pinColor));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${MARKER_WIDTH}" height="${MARKER_HEIGHT}">
    ${markerContent}
  </svg>`;
}

function getIconNameForCategory(category: string): string {
  return `category-${category.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
}

async function addMarker(map: MLMap, name: string, pinColor: string, iconColor: string, icon?: string): Promise<void> {
  if (map.hasImage(name)) return;
  const markerSvg = getMarkerSvg();
  const svg = icon
    ? createCompositeMarkerSvg(markerSvg, await fetchMaterialIconSvg(icon), pinColor, iconColor)
    : createPlainMarkerSvg(markerSvg, pinColor);
  map.addImage(name, await svgToImage(svg, MARKER_WIDTH, MARKER_HEIGHT));
}

/** Registers the normal and selected pin for every category, and the two fallback pins. */
export async function preloadCategoryIcons(map: MLMap, config: IconConfig): Promise<void> {
  const { markerIconColor, markerSelectedColor, markerSelectedIconColor } = config.paint;
  const loads = [
    addMarker(map, FALLBACK_MARKER_NAME, config.defaultColor, markerIconColor),
    addMarker(map, FALLBACK_MARKER_NAME + SELECTED_SUFFIX, markerSelectedColor, markerSelectedIconColor),
  ];
  for (const [category, { icon, color }] of Object.entries(config.categories)) {
    const name = getIconNameForCategory(category);
    loads.push(addMarker(map, name, color || config.defaultColor, markerIconColor, icon));
    loads.push(addMarker(map, name + SELECTED_SUFFIX, markerSelectedColor, markerSelectedIconColor, icon));
  }
  await Promise.all(loads);
}

export function buildIconConfig(paramsConfig?: Partial<Omit<IconConfig, 'paint'>>, paint: MapPaint = defaultPaint): IconConfig {
  return {
    categories: {
      ...defaultCategoryIcons,
      ...(paramsConfig?.categories || {}),
    },
    defaultIcon: paramsConfig?.defaultIcon || 'place',
    defaultColor: paramsConfig?.defaultColor || paint.markerColor,
    paint,
  };
}

/** A MapLibre `match` on the feature's category giving its pin image name. */
export function iconExpression(config: IconConfig, selected = false): any[] {
  const suffix = selected ? SELECTED_SUFFIX : '';
  const expression: any[] = ['match', ['get', 'category']];
  for (const category of Object.keys(config.categories)) {
    expression.push(category, getIconNameForCategory(category) + suffix);
  }
  expression.push(FALLBACK_MARKER_NAME + suffix);
  return expression;
}
