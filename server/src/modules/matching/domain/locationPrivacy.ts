export interface GeoJsonPoint {
  type: 'Point';
  /** [longitude, latitude] in degrees */
  coordinates: [number, number];
}

/**
 * Coarsens coordinates to protect donor privacy.
 * Rounding to 2 decimal places provides approximately ~1.1km resolution at the equator,
 * masking exact street addresses and residential buildings while preserving neighborhood-level
 * proximity for emergency matching.
 */
export function coarsenCoordinates(
  coordinates: [number, number],
  decimalPlaces = 2,
): [number, number] {
  const factor = Math.pow(10, decimalPlaces);
  const lon = Math.round(coordinates[0] * factor) / factor;
  const lat = Math.round(coordinates[1] * factor) / factor;
  return [lon, lat];
}

/**
 * Returns a coarse GeoJSON Point suitable for sharing with non-owners and external parties.
 */
export function toCoarseLocation(location: GeoJsonPoint, decimalPlaces = 2): GeoJsonPoint {
  return {
    type: 'Point',
    coordinates: coarsenCoordinates(location.coordinates, decimalPlaces),
  };
}
