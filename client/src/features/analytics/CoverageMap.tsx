import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { GeographicCoverage } from './types';

export interface CoverageMapProps {
  coverage?: GeographicCoverage;
  isLoading?: boolean;
}

export const CoverageMap: React.FC<CoverageMapProps> = ({ coverage, isLoading }) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Default center on India
    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Dark canvas tiles (CartoDB dark matter)
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    markersLayerRef.current = layerGroup;
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Update markers when coverage data updates
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;

    markersLayerRef.current.clearLayers();

    if (!coverage?.facilities?.length) return;

    const bounds: L.LatLngTuple[] = [];

    coverage.facilities.forEach((fac) => {
      // coordinates are [lng, lat]
      const [lng, lat] = fac.coordinates;
      if (typeof lat !== 'number' || typeof lng !== 'number') return;

      bounds.push([lat, lng]);

      // Custom SVG pin adhering to design.md tokens
      const customIcon = L.divIcon({
        className: 'custom-facility-pin',
        html: `
          <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px;">
            <div style="position: absolute; width: 24px; height: 24px; border-radius: 50%; background: rgba(225, 29, 72, 0.2); border: 1px solid #e11d48; animation: pulse 2s infinite;"></div>
            <div style="width: 8px; height: 8px; border-radius: 50%; background: #ffffff;"></div>
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([lat, lng], { icon: customIcon });

      const popupContent = `
        <div style="font-family: monospace; font-size: 11px; color: #ffffff; background: #191919; padding: 8px; border: 1px solid #212327; border-radius: 4px;">
          <div style="font-weight: bold; text-transform: uppercase; color: #ffffff;">${fac.name}</div>
          <div style="color: #7d8187; margin-top: 2px;">${fac.city}, ${fac.state}</div>
          <div style="margin-top: 6px; padding-top: 4px; border-top: 1px solid #212327; color: #a0c3ec;">
            Donors in Radius: <span style="font-weight: bold; color: #ffffff;">${fac.totalDonorsCovered}</span>
          </div>
        </div>
      `;

      marker.bindPopup(popupContent);
      markersLayerRef.current?.addLayer(marker);
    });

    if (bounds.length > 0) {
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
    }
  }, [coverage]);

  return (
    <div className="relative border border-hairline rounded-card overflow-hidden bg-card">
      <div className="p-3 bg-canvas-soft border-b border-hairline flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-crimson" />
          <span className="text-xs font-mono uppercase tracking-caption-mono text-ink">
            Live Geographic Coverage
          </span>
        </div>
        <div className="text-[11px] font-mono text-mute">
          {coverage ? `${coverage.totalFacilities} Nodes Active · ${coverage.totalDonorsMapped} Donors Mapped` : 'Loading coverage...'}
        </div>
      </div>
      <div ref={mapContainerRef} className="h-96 w-full z-0" />
      {isLoading && (
        <div className="absolute inset-0 bg-canvas/60 flex items-center justify-center font-mono text-xs text-ink">
          Updating geographic indexes...
        </div>
      )}
    </div>
  );
};
