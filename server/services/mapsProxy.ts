import type { WeatherSnapshot } from '../../src/types/civic.js';

const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const OSM_USER_AGENT = 'CivicShield-AI/1.0 (civic-operations-platform)';

function getMapsApiKey(): string {
  return process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '';
}

export class QuotaExceededError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 429) {
    super(message);
    this.name = 'QuotaExceededError';
    this.statusCode = statusCode;
  }
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  locationName: string;
  placeId?: string;
  plusCode?: string;
  quotaLimited?: boolean;
  source:
    | 'google-geocoding-v4'
    | 'google-geocoding-legacy-rest'
    | 'osm-nominatim'
    | 'osm-photon'
    | 'local-sector'
    | 'coordinate-fallback';
}

// In-memory geocode cache to avoid Nominatim 1-req/s throttling & speed up repeated lookups
const reverseCache = new Map<string, { result: GeocodeResult; ts: number }>();
const forwardCache = new Map<string, { results: GeocodeResult[]; ts: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

let lastNominatimCallMs = 0;

async function fetchJsonSafe<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(5000),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && !contentType.includes('geo+json')) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

const LOCAL_SECTORS: Array<{ name: string; address: string; lat: number; lng: number }> = [
  {
    name: 'Ekta Nagar Main Rd, KR Puram',
    address: 'Ekta Nagar Main Road, Devasandra, KR Puram, Bengaluru 560036',
    lat: 13.0182,
    lng: 77.7118,
  },
  {
    name: 'Hoodi Circle Junction',
    address: 'ITPL Main Rd, Hoodi Circle, Bengaluru 560048',
    lat: 12.9968,
    lng: 77.7142,
  },
  {
    name: 'KR Puram Cable Bridge Approach',
    address: 'Old Madras Rd, KR Puram, Bengaluru 560036',
    lat: 13.0046,
    lng: 77.6948,
  },
  {
    name: 'Ayyappa Nagar 3rd Cross',
    address: '3rd Cross Rd, Ayyappa Nagar, KR Puram, Bengaluru 560036',
    lat: 13.0155,
    lng: 77.7064,
  },
  {
    name: 'Mahadevapura Bus Bay',
    address: 'Outer Ring Rd, Mahadevapura, Bengaluru 560048',
    lat: 12.9922,
    lng: 77.6979,
  },
  {
    name: 'Battarahalli Bus Stop',
    address: 'Old Madras Rd, Battarahalli, Bengaluru 560049',
    lat: 13.0258,
    lng: 77.7219,
  },
  {
    name: 'Devasandra Industrial Area',
    address: 'Devasandra Industrial Area, KR Puram, Bengaluru 560036',
    lat: 13.0088,
    lng: 77.7022,
  },
];

function matchLocalSectorByCoords(lat: number, lng: number): GeocodeResult | null {
  let closest: (typeof LOCAL_SECTORS)[number] | null = null;
  let minDist = Infinity;
  for (const s of LOCAL_SECTORS) {
    const d = Math.hypot(s.lat - lat, s.lng - lng);
    if (d < minDist) {
      minDist = d;
      closest = s;
    }
  }
  // ~1.5 km radius match
  if (closest && minDist < 0.015) {
    return {
      lat,
      lng,
      formattedAddress: `Near ${closest.address}`,
      locationName: closest.name,
      source: 'local-sector',
    };
  }
  return null;
}

function matchLocalSectorByQuery(query: string): GeocodeResult[] {
  const q = query.toLowerCase();
  return LOCAL_SECTORS.filter(
    (s) => s.name.toLowerCase().includes(q) || s.address.toLowerCase().includes(q)
  ).map((s) => ({
    lat: s.lat,
    lng: s.lng,
    formattedAddress: s.address,
    locationName: s.name,
    source: 'local-sector' as const,
  }));
}

function wmoCodeToCondition(code: number): { text: string; type: string } {
  if (code === 0) return { text: 'Clear Sky', type: 'CLEAR' };
  if (code === 1 || code === 2) return { text: 'Partly Cloudy', type: 'PARTLY_CLOUDY' };
  if (code === 3) return { text: 'Overcast', type: 'CLOUDY' };
  if (code === 45 || code === 48) return { text: 'Fog', type: 'FOG' };
  if (code >= 51 && code <= 57) return { text: 'Drizzle', type: 'LIGHT_RAIN' };
  if (code >= 61 && code <= 67) return { text: 'Rain', type: 'RAIN' };
  if (code >= 71 && code <= 77) return { text: 'Snow', type: 'SNOW' };
  if (code >= 80 && code <= 82) return { text: 'Rain Showers', type: 'RAIN' };
  if (code >= 95) return { text: 'Thunderstorm', type: 'THUNDERSTORM' };
  return { text: 'Partly Cloudy', type: 'PARTLY_CLOUDY' };
}

function degreesToCardinal(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const idx = Math.round(((deg % 360) / 22.5)) % 16;
  return dirs[idx] || 'NE';
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

function formatPhotonFeature(feat: PhotonFeature, overrideLat?: number, overrideLng?: number): GeocodeResult | null {
  const coords = feat.geometry?.coordinates;
  const p = feat.properties;
  if (!coords || coords.length < 2 || !p) return null;
  const parts = [
    p.name,
    p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street,
    p.locality || p.district,
    p.city,
    p.state,
    p.postcode,
    p.country,
  ].filter((x, idx, arr) => Boolean(x) && arr.indexOf(x) === idx);

  const formattedAddress = parts.join(', ');
  if (!formattedAddress) return null;

  return {
    lat: overrideLat ?? coords[1],
    lng: overrideLng ?? coords[0],
    formattedAddress,
    locationName: p.name || p.locality || p.district || p.street || p.city || 'Verified Location',
    placeId: p.osm_id ? `photon-${p.osm_id}` : undefined,
    source: 'osm-photon',
  };
}

async function reverseGeocodePhoton(lat: number, lng: number): Promise<GeocodeResult | null> {
  const url = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
  const res = await fetchJsonSafe<{ features?: PhotonFeature[] }>(url);
  if (!res.ok || !res.data?.features?.length) return null;
  return formatPhotonFeature(res.data.features[0], lat, lng);
}

async function forwardGeocodePhoton(
  query: string,
  biasLat = 13.012,
  biasLng = 77.707,
  limit = 5
): Promise<GeocodeResult[]> {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('lat', String(biasLat));
  url.searchParams.set('lon', String(biasLng));
  url.searchParams.set('limit', String(limit));

  const res = await fetchJsonSafe<{ features?: PhotonFeature[] }>(url.toString());
  if (!res.ok || !res.data?.features?.length) return [];
  return res.data.features
    .map((f) => formatPhotonFeature(f))
    .filter((item): item is GeocodeResult => item !== null);
}

async function reverseGeocodeNominatim(lat: number, lng: number): Promise<GeocodeResult | null> {
  const now = Date.now();
  if (now - lastNominatimCallMs < 1100) {
    return null;
  }
  lastNominatimCallMs = now;

  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));
  url.searchParams.set('addressdetails', '1');

  const res = await fetchJsonSafe<{
    display_name?: string;
    place_id?: number;
    address?: {
      suburb?: string;
      neighbourhood?: string;
      road?: string;
      city_district?: string;
      city?: string;
      town?: string;
      village?: string;
    };
  }>(url.toString(), {
    headers: {
      Accept: 'application/json',
      'User-Agent': OSM_USER_AGENT,
    },
  });

  if (!res.ok || !res.data?.display_name) return null;
  const addr = res.data.address;
  const area =
    addr?.neighbourhood ||
    addr?.suburb ||
    addr?.road ||
    addr?.city_district ||
    addr?.city ||
    addr?.town ||
    addr?.village ||
    res.data.display_name.split(',')[0];

  return {
    lat,
    lng,
    formattedAddress: res.data.display_name,
    locationName: area || 'Verified Location',
    placeId: res.data.place_id ? `osm-${res.data.place_id}` : undefined,
    source: 'osm-nominatim',
  };
}

async function forwardGeocodeNominatim(
  address: string,
  biasLat = 13.012,
  biasLng = 77.707,
  limit = 5
): Promise<GeocodeResult[]> {
  const now = Date.now();
  if (now - lastNominatimCallMs < 1100) {
    return [];
  }
  lastNominatimCallMs = now;

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', address);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set(
    'viewbox',
    `${(biasLng - 0.5).toFixed(4)},${(biasLat + 0.5).toFixed(4)},${(biasLng + 0.5).toFixed(4)},${(biasLat - 0.5).toFixed(4)}`
  );
  url.searchParams.set('bounded', '0');

  const res = await fetchJsonSafe<
    Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
      place_id?: number;
    }>
  >(url.toString(), {
    headers: {
      Accept: 'application/json',
      'User-Agent': OSM_USER_AGENT,
    },
  });

  if (!res.ok || !Array.isArray(res.data)) return [];
  return res.data
    .filter((item) => item.lat && item.lon)
    .map((item) => ({
      lat: Number(item.lat),
      lng: Number(item.lon),
      formattedAddress: item.display_name || address,
      locationName: (item.display_name || address).split(',')[0],
      placeId: item.place_id ? `osm-${item.place_id}` : undefined,
      source: 'osm-nominatim' as const,
    }));
}

async function fetchOpenMeteoWeather(lat: number, lng: number): Promise<WeatherSnapshot | null> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lng));
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m'
  );
  url.searchParams.set('hourly', 'precipitation_probability');
  url.searchParams.set('forecast_days', '1');

  const res = await fetchJsonSafe<{
    current?: {
      time?: string;
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      precipitation?: number;
      weather_code?: number;
      wind_speed_10m?: number;
      wind_direction_10m?: number;
    };
    hourly?: {
      precipitation_probability?: number[];
    };
  }>(url.toString());

  if (!res.ok || !res.data?.current) return null;
  const cur = res.data.current;
  const cond = wmoCodeToCondition(cur.weather_code ?? 1);
  const precipProb = res.data.hourly?.precipitation_probability?.[0] ?? (cur.precipitation ? 70 : 10);

  return {
    tempC: Number((cur.temperature_2m ?? 25).toFixed(1)),
    feelsLikeC: Number((cur.apparent_temperature ?? cur.temperature_2m ?? 26).toFixed(1)),
    conditionText: cond.text,
    conditionType: cond.type,
    humidity: Math.round(cur.relative_humidity_2m ?? 58),
    windKph: Math.round(cur.wind_speed_10m ?? 12),
    windCardinal: degreesToCardinal(cur.wind_direction_10m ?? 45),
    precipChance: Math.round(precipProb),
    thunderstormChance: (cur.weather_code ?? 0) >= 95 ? 75 : 5,
    observedAt: cur.time ? new Date(cur.time).toISOString() : new Date().toISOString(),
    source: 'estimated',
  };
}

export async function reverseGeocodeCoords(lat: number, lng: number): Promise<GeocodeResult> {
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.result;
  }

  let quotaLimited = false;
  const apiKey = getMapsApiKey();

  if (apiKey) {
    // Primary: Google Maps Geocoding API v4
    try {
      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));
      url.searchParams.append('languageCode', 'en');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,results.plusCode,plusCode',
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        signal: AbortSignal.timeout(4500),
      });

      if (response.status === 429) {
        quotaLimited = true;
      } else if (response.ok) {
        const data = (await response.json()) as {
          results?: Array<{
            placeId?: string;
            formattedAddress?: string;
            addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
            plusCode?: { compoundCode?: string; globalCode?: string };
          }>;
          plusCode?: { compoundCode?: string; globalCode?: string };
        };

        const first = data.results?.[0];
        if (first?.formattedAddress) {
          const sublocality = first.addressComponents?.find((c) =>
            c.types?.some((t) => t === 'sublocality' || t === 'neighborhood' || t === 'locality')
          );
          const result: GeocodeResult = {
            lat,
            lng,
            formattedAddress: first.formattedAddress,
            locationName: sublocality?.longText || first.formattedAddress.split(',')[0] || 'Verified Location',
            placeId: first.placeId,
            plusCode: first.plusCode?.compoundCode || data.plusCode?.compoundCode || data.plusCode?.globalCode,
            source: 'google-geocoding-v4',
          };
          reverseCache.set(cacheKey, { result, ts: Date.now() });
          return result;
        }
      }
    } catch {
      // Fall through cleanly to keyless providers
    }

    // Secondary Google REST fallback
    if (!quotaLimited) {
      try {
        const legacyUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
          `${lat},${lng}`
        )}&key=${encodeURIComponent(apiKey)}`;
        const res = await fetchJsonSafe<{
          status?: string;
          results?: Array<{
            place_id?: string;
            formatted_address?: string;
            address_components?: Array<{ long_name?: string; types?: string[] }>;
            plus_code?: { compound_code?: string };
          }>;
        }>(legacyUrl, {
          headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID },
        });
        if (res.status === 429 || res.data?.status === 'OVER_QUERY_LIMIT') {
          quotaLimited = true;
        } else if (res.data?.results?.[0]?.formatted_address) {
          const top = res.data.results[0];
          const area = top.address_components?.find((c) =>
            c.types?.some((t) => t === 'sublocality' || t === 'neighborhood' || t === 'locality')
          );
          const result: GeocodeResult = {
            lat,
            lng,
            formattedAddress: top.formatted_address!,
            locationName: area?.long_name || top.formatted_address!.split(',')[0] || 'Verified Location',
            placeId: top.place_id,
            plusCode: top.plus_code?.compound_code,
            source: 'google-geocoding-legacy-rest',
          };
          reverseCache.set(cacheKey, { result, ts: Date.now() });
          return result;
        }
      } catch {
        // Fall through cleanly
      }
    }
  }

  // Keyless fallback 1: Photon (no 1-req/s cap)
  const photonResult = await reverseGeocodePhoton(lat, lng);
  if (photonResult) {
    const finalRes = quotaLimited ? { ...photonResult, quotaLimited } : photonResult;
    reverseCache.set(cacheKey, { result: finalRes, ts: Date.now() });
    return finalRes;
  }

  // Keyless fallback 2: OpenStreetMap Nominatim
  const osmResult = await reverseGeocodeNominatim(lat, lng);
  if (osmResult) {
    const finalRes = quotaLimited ? { ...osmResult, quotaLimited } : osmResult;
    reverseCache.set(cacheKey, { result: finalRes, ts: Date.now() });
    return finalRes;
  }

  // Keyless fallback 3: Local operational sector proximity match
  const localMatch = matchLocalSectorByCoords(lat, lng);
  if (localMatch) {
    return quotaLimited ? { ...localMatch, quotaLimited } : localMatch;
  }

  return {
    lat,
    lng,
    formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    locationName: `Sector (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
    quotaLimited,
    source: 'coordinate-fallback',
  };
}

function parseCoordinatePair(input: string): { lat: number; lng: number } | null {
  const m = input.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export async function searchAddressSuggestions(
  address: string,
  biasLat = 13.012,
  biasLng = 77.707
): Promise<GeocodeResult[]> {
  const clean = address.trim();
  if (!clean) return [];

  // Direct coordinate input support (e.g. "13.0185, 77.7115")
  const coordPair = parseCoordinatePair(clean);
  if (coordPair) {
    const resolved = await reverseGeocodeCoords(coordPair.lat, coordPair.lng);
    return [resolved];
  }

  const cacheKey = `${clean.toLowerCase()}@${biasLat.toFixed(2)},${biasLng.toFixed(2)}`;
  const cached = forwardCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.results;
  }

  const localMatches = matchLocalSectorByQuery(clean);
  let quotaLimited = false;
  const apiKey = getMapsApiKey();

  if (apiKey) {
    try {
      const url = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(clean)}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.location,results.addressComponents',
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        signal: AbortSignal.timeout(4500),
      });
      if (response.status === 429) {
        quotaLimited = true;
      } else if (response.ok) {
        const data = (await response.json()) as {
          results?: Array<{
            placeId?: string;
            formattedAddress?: string;
            location?: { latitude?: number; longitude?: number };
            addressComponents?: Array<{ longText?: string; types?: string[] }>;
          }>;
        };
        const items = (data.results || [])
          .filter((r) => r.location?.latitude !== undefined && r.location?.longitude !== undefined)
          .map((r) => {
            const area = r.addressComponents?.find((c) =>
              c.types?.some((t) => t === 'sublocality' || t === 'locality')
            );
            return {
              lat: r.location!.latitude!,
              lng: r.location!.longitude!,
              formattedAddress: r.formattedAddress || clean,
              locationName: area?.longText || (r.formattedAddress || clean).split(',')[0],
              placeId: r.placeId,
              source: 'google-geocoding-v4' as const,
            };
          });
        if (items.length > 0) {
          forwardCache.set(cacheKey, { results: items, ts: Date.now() });
          return items;
        }
      }
    } catch {
      // fall through
    }
  }

  // Keyless Photon (location-biased) + Nominatim fallback
  const photonMatches = await forwardGeocodePhoton(clean, biasLat, biasLng, 5);
  const nominatimMatches =
    photonMatches.length > 0 ? [] : await forwardGeocodeNominatim(clean, biasLat, biasLng, 5);

  const combined = [...localMatches, ...photonMatches, ...nominatimMatches]
    .filter((item, idx, arr) => {
      const key = `${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
      return arr.findIndex((other) => `${other.lat.toFixed(3)},${other.lng.toFixed(3)}` === key) === idx;
    })
    .map((item) => (quotaLimited ? { ...item, quotaLimited } : item));

  if (combined.length > 0) {
    forwardCache.set(cacheKey, { results: combined, ts: Date.now() });
  }

  return combined;
}

export async function forwardGeocodeAddress(
  address: string,
  biasLat = 13.012,
  biasLng = 77.707
): Promise<GeocodeResult | null> {
  const results = await searchAddressSuggestions(address, biasLat, biasLng);
  return results[0] ?? null;
}

export async function fetchCurrentWeather(lat: number, lng: number): Promise<WeatherSnapshot> {
  const apiKey = getMapsApiKey();
  const nowIso = new Date().toISOString();

  if (apiKey) {
    try {
      const url = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
      url.searchParams.append('key', apiKey);
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        signal: AbortSignal.timeout(4500),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          currentTime?: string;
          weatherCondition?: {
            type?: string;
            description?: { text?: string };
          };
          temperature?: { degrees?: number };
          feelsLikeTemperature?: { degrees?: number };
          relativeHumidity?: number;
          wind?: {
            direction?: { cardinal?: string };
            speed?: { value?: number };
          };
          precipitation?: {
            probability?: { percent?: number };
          };
          thunderstormProbability?: number;
        };

        return {
          tempC: Number((data.temperature?.degrees ?? 26).toFixed(1)),
          feelsLikeC: Number((data.feelsLikeTemperature?.degrees ?? data.temperature?.degrees ?? 27).toFixed(1)),
          conditionText: data.weatherCondition?.description?.text ?? 'Clear',
          conditionType: data.weatherCondition?.type ?? 'CLEAR',
          humidity: data.relativeHumidity ?? 58,
          windKph: Math.round(data.wind?.speed?.value ?? 12),
          windCardinal: (data.wind?.direction?.cardinal ?? 'NE').replace(/_/g, ' '),
          precipChance: data.precipitation?.probability?.percent ?? 10,
          thunderstormChance: data.thunderstormProbability ?? 5,
          observedAt: data.currentTime ?? nowIso,
          source: 'google-weather-api',
        };
      }
    } catch {
      // Fall through cleanly to Open-Meteo
    }
  }

  const openMeteo = await fetchOpenMeteoWeather(lat, lng);
  if (openMeteo) return openMeteo;

  const latFactor = Math.abs(lat) % 10;
  return {
    tempC: Number((24.5 + (latFactor % 4) * 1.1).toFixed(1)),
    feelsLikeC: Number((25.8 + (latFactor % 4) * 1.2).toFixed(1)),
    conditionText: 'Partly Cloudy',
    conditionType: 'PARTLY_CLOUDY',
    humidity: 62,
    windKph: 14,
    windCardinal: 'ENE',
    precipChance: 20,
    thunderstormChance: 5,
    observedAt: nowIso,
    source: 'estimated',
  };
}
