export interface RouteEstimate {
  distanceMetres: number;
  durationMinutes: number;
}

export interface RoutingProviderPort {
  getRoute(
    origin: [number, number], // [lng, lat]
    destination: [number, number], // [lng, lat]
  ): Promise<RouteEstimate | null>;
}
