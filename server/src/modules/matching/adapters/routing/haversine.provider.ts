import type { RoutingProviderPort, RouteEstimate } from '../../ports/routing-provider.port.js';

/**
 * Great-circle distance calculation using Haversine formula, with an assumed
 * urban velocity for travel time estimation. Completely self-contained with no external I/O.
 */
export class HaversineProvider implements RoutingProviderPort {
  constructor(private readonly assumedUrbanSpeedKmH: number = 30) {}

  async getRoute(
    origin: [number, number],
    destination: [number, number],
  ): Promise<RouteEstimate | null> {
    const [lon1, lat1] = origin;
    const [lon2, lat2] = destination;

    const R = 6371000; // Earth radius in metres
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceMetres = Math.round(R * c);

    // Speed in metres per minute: (km/h * 1000) / 60
    const metresPerMinute = (this.assumedUrbanSpeedKmH * 1000) / 60;
    const durationMinutes = Math.max(1, Math.round(distanceMetres / metresPerMinute));

    return {
      distanceMetres,
      durationMinutes,
    };
  }
}
