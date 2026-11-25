import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Search, MapPin, X, Loader2 } from 'lucide-react';

// Custom Leaflet marker icon using SVG to eliminate asset 404s
const pinIcon = L.divIcon({
  className: 'custom-map-pin',
  html: `<div style="
    width: 24px;
    height: 24px;
    background: #dc2626;
    border: 2px solid #ffffff;
    border-radius: 50%;
    box-shadow: 0 0 0 4px rgba(220, 38, 38, 0.3);
    cursor: pointer;
  "></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

interface NominatimResult {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
}

export interface LocationPickerProps {
  value?: [number, number]; // [longitude, latitude] (GeoJSON Point format)
  onChange?: (coords: [number, number], addressName?: string) => void;
  label?: string;
  error?: string;
  readOnly?: boolean;
}

// Inner helper to handle map clicks and sync center
function MapClickHandler({
  onSelect,
  readOnly,
}: {
  onSelect: (coords: [number, number]) => void;
  readOnly?: boolean;
}) {
  useMapEvents({
    click(e) {
      if (readOnly) return;
      onSelect([e.latlng.lng, e.latlng.lat]);
    },
  });
  return null;
}

function MapRecenter({ center }: { center: [number, number] }) {
  const map = useMapEvents({});
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: true });
  }, [center, map]);
  return null;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  value,
  onChange,
  label = 'Geographical Location',
  error,
  readOnly = false,
}) => {
  // Default coordinates (New Delhi: lng 77.2090, lat 28.6139) if undefined
  const currentCoords: [number, number] = value ?? [77.209, 28.6139];
  const centerLat = currentCoords[1];
  const centerLng = currentCoords[0];

  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim() || query.length < 3) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setSearchError(null);

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          query,
        )}&limit=5&email=contact@raktsetu.org`,
      );

      if (!response.ok) {
        throw new Error('Geocoding service unavailable');
      }

      const data = (await response.json()) as NominatimResult[];
      setResults(data);
      setShowDropdown(true);
    } catch {
      setSearchError('Failed to fetch address suggestions. Please click directly on the map.');
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (val.trim().length >= 3) {
      searchTimeoutRef.current = setTimeout(() => {
        void handleSearch(val);
      }, 400);
    } else {
      setResults([]);
      setShowDropdown(false);
    }
  };

  const handleSelectResult = (result: NominatimResult) => {
    const lat = parseFloat(result.lat);
    const lon = parseFloat(result.lon);
    onChange?.([lon, lat], result.display_name);
    setSearchQuery(result.display_name);
    setShowDropdown(false);
  };

  const handleMapClick = (coords: [number, number]) => {
    onChange?.(coords);
  };

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="font-mono text-xs uppercase tracking-wider text-ink-muted">{label}</label>
        <span className="font-mono text-[11px] text-ink-muted">
          LON: {centerLng.toFixed(4)} | LAT: {centerLat.toFixed(4)}
        </span>
      </div>

      {!readOnly && (
        <div className="relative">
          <div className="relative flex items-center">
            <Search className="absolute left-3 w-4 h-4 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={handleInputChange}
              placeholder="Search address or landmark..."
              className="w-full pl-9 pr-9 py-2 bg-canvas-soft border border-hairline rounded-sm text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-ink-muted transition-colors font-sans"
            />
            {isSearching && (
              <Loader2 className="absolute right-3 w-4 h-4 text-ink-muted animate-spin" />
            )}
            {!isSearching && searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setResults([]);
                  setShowDropdown(false);
                }}
                className="absolute right-3 p-0.5 text-ink-muted hover:text-ink transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchError && <p className="mt-1 text-xs text-crimson font-mono">{searchError}</p>}

          {showDropdown && results.length > 0 && (
            <div className="absolute z-[1000] w-full mt-1 bg-card border border-hairline rounded-sm shadow-none max-h-60 overflow-y-auto">
              {results.map((res) => (
                <button
                  key={res.place_id}
                  type="button"
                  onClick={() => handleSelectResult(res)}
                  className="w-full text-left px-3 py-2 text-xs text-ink hover:bg-canvas-soft border-b border-hairline last:border-b-0 flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-crimson flex-shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{res.display_name}</span>
                </button>
              ))}
            </div>
          )}

          {showDropdown && results.length === 0 && !isSearching && searchQuery.length >= 3 && (
            <div className="absolute z-[1000] w-full mt-1 bg-card border border-hairline rounded-sm p-3 text-center">
              <p className="text-xs text-ink-muted">
                No locations found for &quot;{searchQuery}&quot;
              </p>
            </div>
          )}
        </div>
      )}

      <div className="relative w-full h-64 rounded-sm overflow-hidden border border-hairline bg-canvas">
        <MapContainer
          center={[centerLat, centerLng]}
          zoom={13}
          scrollWheelZoom={false}
          className="w-full h-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onSelect={handleMapClick} readOnly={readOnly} />
          <MapRecenter center={[centerLat, centerLng]} />
          {value && <Marker position={[centerLat, centerLng]} icon={pinIcon} />}
        </MapContainer>

        {!readOnly && (
          <div className="absolute bottom-2 left-2 z-[400] bg-canvas/80 backdrop-blur-xs px-2 py-1 rounded-sm border border-hairline">
            <p className="text-[10px] text-ink-muted font-mono uppercase tracking-wider">
              Click anywhere on map to reposition pin
            </p>
          </div>
        )}
      </div>

      {error && <p className="text-xs text-crimson font-mono">{error}</p>}
    </div>
  );
};
