import { describe, it, expect } from 'vitest';
import {
  coarsenCoordinates,
  toCoarseLocation,
  type GeoJsonPoint,
} from '../src/modules/matching/domain/locationPrivacy.js';

describe('Location Privacy (Pure Domain)', () => {
  it('coarsens high-precision coordinates to 2 decimal places by default', () => {
    // Exact location: [77.594562, 12.971598]
    const exact: [number, number] = [77.594562, 12.971598];
    const coarse = coarsenCoordinates(exact);

    expect(coarse).toEqual([77.59, 12.97]);
  });

  it('supports custom decimal places rounding', () => {
    const exact: [number, number] = [77.594562, 12.971598];
    const coarse1 = coarsenCoordinates(exact, 1);
    expect(coarse1).toEqual([77.6, 13.0]);

    const coarse3 = coarsenCoordinates(exact, 3);
    expect(coarse3).toEqual([77.595, 12.972]);
  });

  it('converts GeoJsonPoint to coarse representation', () => {
    const exactPoint: GeoJsonPoint = {
      type: 'Point',
      coordinates: [-73.985131, 40.748817],
    };

    const coarsePoint = toCoarseLocation(exactPoint);

    expect(coarsePoint.type).toBe('Point');
    expect(coarsePoint.coordinates).toEqual([-73.99, 40.75]);
    // Ensure original object is not mutated
    expect(exactPoint.coordinates).toEqual([-73.985131, 40.748817]);
  });
});
