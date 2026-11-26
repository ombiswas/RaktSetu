import { describe, it, expect, vi } from 'vitest';
import { HaversineProvider } from '../src/modules/matching/adapters/routing/haversine.provider.js';
import { OpenRouteServiceProvider } from '../src/modules/matching/adapters/routing/open-routeservice.provider.js';

describe('Routing Providers (Haversine & OpenRouteService)', () => {
  const origin: [number, number] = [77.209, 28.5672]; // AIIMS New Delhi
  const destination: [number, number] = [77.2075, 28.5701]; // ~350m away

  describe('HaversineProvider', () => {
    it('calculates great-circle distance and estimated duration correctly', async () => {
      const provider = new HaversineProvider(30); // 30 km/h
      const route = await provider.getRoute(origin, destination);

      expect(route).not.toBeNull();
      expect(route!.distanceMetres).toBeGreaterThan(250);
      expect(route!.distanceMetres).toBeLessThan(500);
      expect(route!.durationMinutes).toBeGreaterThanOrEqual(1);
    });
  });

  describe('OpenRouteServiceProvider', () => {
    it('delegates to fallback provider when no API key is configured', async () => {
      const fallback = new HaversineProvider();
      const orsProvider = new OpenRouteServiceProvider({
        apiKey: undefined,
        fallbackProvider: fallback,
      });

      const route = await orsProvider.getRoute(origin, destination);
      expect(route).not.toBeNull();
      expect(route!.distanceMetres).toBeGreaterThan(0);
    });

    it('enforces daily quota limit awareness and falls back gracefully', async () => {
      const fallback = new HaversineProvider();
      const orsProvider = new OpenRouteServiceProvider({
        apiKey: 'mock-ors-key',
        dailyLimit: 2, // Set tiny daily limit
        fallbackProvider: fallback,
      });

      // Mock fetch
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          routes: [{ summary: { distance: 1500, duration: 300 } }],
        }),
      });
      global.fetch = mockFetch;

      // 1st request -> uses ORS
      const r1 = await orsProvider.getRoute(origin, destination);
      expect(r1).toEqual({ distanceMetres: 1500, durationMinutes: 5 });
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // 2nd request -> uses ORS
      await orsProvider.getRoute(origin, destination);
      expect(mockFetch).toHaveBeenCalledTimes(2);

      // 3rd request -> hits daily limit, delegates to fallback without calling fetch
      const r3 = await orsProvider.getRoute(origin, destination);
      expect(mockFetch).toHaveBeenCalledTimes(2); // Still 2!
      expect(r3).not.toBeNull();
      expect(r3!.distanceMetres).toBeGreaterThan(0);
    });

    it('handles network timeouts and errors gracefully by falling back', async () => {
      const fallback = new HaversineProvider();
      const orsProvider = new OpenRouteServiceProvider({
        apiKey: 'mock-ors-key',
        fallbackProvider: fallback,
      });

      // Mock fetch rejection
      global.fetch = vi.fn().mockRejectedValue(new Error('Network timeout'));

      const route = await orsProvider.getRoute(origin, destination);
      // Failsafe: matching never breaks; returns fallback estimate
      expect(route).not.toBeNull();
      expect(route!.distanceMetres).toBeGreaterThan(0);
    });
  });
});
