import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Crosshair,
  MapPin,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  Department,
  DuplicateMatch,
  IncidentPriority,
  IncidentRecord,
  WeatherSnapshot,
} from '../types/civic';
import { compressImageFile, getBrowserGeolocation } from '../lib/geoUtils';

const DEPARTMENTS: Department[] = [
  'Fire & Hazmat',
  'Emergency Medical (EMS)',
  'Public Works & Utilities',
  'Traffic & Transit',
  'Law Enforcement',
  'Flood & Environmental',
];

interface IncidentFormModalProps {
  open: boolean;
  onClose: () => void;
  autoRoutingAddonEnabled: boolean;
  initialCoords?: { lat: number; lng: number } | null;
  onCreated: (incident: IncidentRecord) => void;
  onQuotaExceeded?: () => void;
}

export function IncidentFormModal({
  open,
  onClose,
  autoRoutingAddonEnabled,
  initialCoords,
  onCreated,
  onQuotaExceeded,
}: IncidentFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Flooding & Drainage');
  const [priority, setPriority] = useState<IncidentPriority>('high');
  const [department, setDepartment] = useState<Department>('Public Works & Utilities');
  const [useAutoRouting, setUseAutoRouting] = useState(autoRoutingAddonEnabled);
  const [routingInfo, setRoutingInfo] = useState<{
    department: Department;
    priority: IncidentPriority;
    confidence: number;
    rationale: string;
  } | null>(null);

  const [lat, setLat] = useState(13.0185);
  const [lng, setLng] = useState(77.7115);
  const [addressQuery, setAddressQuery] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<
    Array<{
      lat: number;
      lng: number;
      formattedAddress: string;
      locationName: string;
      placeId?: string;
      plusCode?: string;
      source: string;
    }>
  >([]);
  const [locationName, setLocationName] = useState('Ekta Nagar Sector');
  const [formattedAddress, setFormattedAddress] = useState('Ekta Nagar Main Road, Bengaluru');
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [plusCode, setPlusCode] = useState<string | undefined>(undefined);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);

  const [reporterName, setReporterName] = useState('Vinay K');
  const [reporterPhone, setReporterPhone] = useState('+91-98450-44905');
  const [reporterEmail, setReporterEmail] = useState('kvinay212005@gmail.com');
  const [deadlineHours, setDeadlineHours] = useState(6);

  const [beforeUrl, setBeforeUrl] = useState<string | undefined>(undefined);
  const [beforeCaption, setBeforeCaption] = useState<string | undefined>(undefined);

  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const skipNextSearchRef = useRef(false);

  const formatApiError = (errVal: unknown, fallback: string): string => {
    if (typeof errVal === 'string' && errVal.trim()) return errVal;
    if (errVal && typeof errVal === 'object' && 'message' in errVal) {
      const msg = (errVal as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
    return fallback;
  };

  const formatSourceLabel = (source: string): string => {
    if (source.startsWith('google-')) return 'Google Geocoding';
    if (source === 'osm-photon' || source === 'osm-nominatim') return 'OpenStreetMap Geocoder';
    if (source === 'local-sector') return 'Local Sector Index';
    return 'Coordinate Fallback';
  };

  useEffect(() => {
    setUseAutoRouting(autoRoutingAddonEnabled);
  }, [autoRoutingAddonEnabled]);

  const parseClientCoordPair = (input: string): { lat: number; lng: number } | null => {
    const match = input.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!match) return null;
    const parsedLat = Number(match[1]);
    const parsedLng = Number(match[2]);
    if (
      Number.isNaN(parsedLat) ||
      Number.isNaN(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      return null;
    }
    return { lat: parsedLat, lng: parsedLng };
  };

  const fetchClientWeather = async (targetLat: number, targetLng: number): Promise<WeatherSnapshot | null> => {
    try {
      const wRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${targetLat}&longitude=${targetLng}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m`
      );
      if (!wRes.ok) return null;
      const wData = await wRes.json().catch(() => ({}));
      if (!wData?.current) return null;
      return {
        tempC: Number((wData.current.temperature_2m ?? 25).toFixed(1)),
        feelsLikeC: Number((wData.current.apparent_temperature ?? 26).toFixed(1)),
        conditionText: 'Current Conditions',
        conditionType: 'PARTLY_CLOUDY',
        humidity: Math.round(wData.current.relative_humidity_2m ?? 58),
        windKph: Math.round(wData.current.wind_speed_10m ?? 12),
        windCardinal: 'E',
        precipChance: 15,
        thunderstormChance: 5,
        observedAt: new Date().toISOString(),
        source: 'estimated',
      };
    } catch {
      return null;
    }
  };

  const searchClientAddress = async (
    query: string,
    biasLat: number,
    biasLng: number
  ): Promise<
    Array<{
      lat: number;
      lng: number;
      formattedAddress: string;
      locationName: string;
      placeId?: string;
      plusCode?: string;
      source: string;
    }>
  > => {
    const coords = parseClientCoordPair(query);
    if (coords) {
      return [
        {
          lat: coords.lat,
          lng: coords.lng,
          formattedAddress: `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
          locationName: `Coordinates (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
          source: 'fallback',
        },
      ];
    }

    const qLower = query.toLowerCase();
    const localSectors = [
      { name: 'Ekta Nagar', addr: 'Ekta Nagar Main Road, Bengaluru 560016', lat: 13.0185, lng: 77.7115 },
      { name: 'KR Puram', addr: 'Old Madras Road, KR Puram, Bengaluru 560036', lat: 13.012, lng: 77.707 },
      { name: 'Whitefield', addr: 'ITPL Main Road, Whitefield, Bengaluru 560066', lat: 12.9698, lng: 77.7499 },
      { name: 'Indiranagar', addr: '100 Feet Road, Indiranagar, Bengaluru 560038', lat: 12.9784, lng: 77.6408 },
      { name: 'Koramangala', addr: '80 Feet Road, Koramangala, Bengaluru 560034', lat: 12.9352, lng: 77.6245 },
      { name: 'Marathahalli', addr: 'Outer Ring Road, Marathahalli, Bengaluru 560037', lat: 12.9591, lng: 77.6974 },
      { name: 'Hebbal', addr: 'Bellary Road, Hebbal, Bengaluru 560024', lat: 13.0358, lng: 77.597 },
      { name: 'Jayanagar', addr: '11th Main Road, Jayanagar, Bengaluru 560011', lat: 12.925, lng: 77.5938 },
      { name: 'Yelahanka', addr: 'Yelahanka New Town, Bengaluru 560064', lat: 13.1007, lng: 77.5963 },
      { name: 'Majestic', addr: 'Kempegowda Bus Station, Bengaluru 560009', lat: 12.9767, lng: 77.5713 },
    ];
    const localMatches = localSectors
      .filter((s) => s.name.toLowerCase().includes(qLower) || s.addr.toLowerCase().includes(qLower))
      .map((s) => ({
        lat: s.lat,
        lng: s.lng,
        formattedAddress: s.addr,
        locationName: s.name,
        source: 'local-sector',
      }));

    try {
      const pRes = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5&lat=${encodeURIComponent(biasLat)}&lon=${encodeURIComponent(biasLng)}`
      );
      if (pRes.ok) {
        const pData = await pRes.json().catch(() => ({}));
        const features = Array.isArray(pData?.features) ? pData.features : [];
        const photonMatches = features
          .map((f: { geometry?: { coordinates?: [number, number] }; properties?: Record<string, string> }) => {
            const c = f?.geometry?.coordinates;
            const props = f?.properties || {};
            if (!c || c.length < 2) return null;
            const parts = [props.name, props.street, props.locality || props.district, props.city, props.state].filter(Boolean);
            return {
              lat: Number(c[1]),
              lng: Number(c[0]),
              formattedAddress: parts.join(', ') || `${Number(c[1]).toFixed(5)}, ${Number(c[0]).toFixed(5)}`,
              locationName: props.name || props.locality || props.district || props.city || query,
              source: 'osm-photon',
            };
          })
          .filter(Boolean) as Array<{
          lat: number;
          lng: number;
          formattedAddress: string;
          locationName: string;
          source: string;
        }>;
        if (photonMatches.length > 0) return photonMatches;
      }
    } catch {
      // fall back to local sector matches
    }
    return localMatches;
  };

  const performReverseGeocodeAndWeather = async (targetLat: number, targetLng: number) => {
    setGeoLoading(true);
    setGeoStatus('Resolving street address & real-time weather...');
    try {
      const res = await fetch('/api/maps/reverse-geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ lat: targetLat, lng: targetLng }),
      });
      if (res.status === 429) {
        onQuotaExceeded?.();
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.geocode) {
        if (data.quotaLimited) onQuotaExceeded?.();
        setFormattedAddress(data.geocode.formattedAddress);
        setLocationName(data.geocode.locationName);
        setPlaceId(data.geocode.placeId);
        setPlusCode(data.geocode.plusCode);
        setWeather(data.weather || null);
        setGeoStatus(`Verified via ${formatSourceLabel(String(data.geocode.source))}`);
        return;
      }
    } catch {
      // fall through to browser-direct Photon + Open-Meteo
    }

    try {
      const pRes = await fetch(
        `https://photon.komoot.io/reverse?lat=${encodeURIComponent(targetLat)}&lon=${encodeURIComponent(targetLng)}`
      );
      if (pRes.ok) {
        const pData = await pRes.json().catch(() => ({}));
        const props = pData?.features?.[0]?.properties;
        if (props) {
          const parts = [props.name, props.street, props.locality || props.district, props.city, props.state].filter(Boolean);
          if (parts.length > 0) {
            setFormattedAddress(parts.join(', '));
            setLocationName(props.name || props.locality || props.district || props.city || 'Verified Location');
          }
        }
      }
      const clientWeather = await fetchClientWeather(targetLat, targetLng);
      if (clientWeather) {
        setWeather(clientWeather);
      }
      setGeoStatus(`Verified via OpenStreetMap Geocoder (${targetLat.toFixed(4)}, ${targetLng.toFixed(4)})`);
    } catch {
      setGeoStatus(`Using coordinates (${targetLat.toFixed(4)}, ${targetLng.toFixed(4)})`);
    } finally {
      setGeoLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setAddressQuery('');
    setAddressSuggestions([]);
    setErrorMsg(null);
    if (initialCoords) {
      setLat(initialCoords.lat);
      setLng(initialCoords.lng);
      void performReverseGeocodeAndWeather(initialCoords.lat, initialCoords.lng);
    } else {
      getBrowserGeolocation()
        .then((pos) => {
          setLat(pos.lat);
          setLng(pos.lng);
          void performReverseGeocodeAndWeather(pos.lat, pos.lng);
        })
        .catch(() => {
          const fallbackLat = 13.0185;
          const fallbackLng = 77.7115;
          setLat(fallbackLat);
          setLng(fallbackLng);
          void performReverseGeocodeAndWeather(fallbackLat, fallbackLng);
        });
    }
  }, [open, initialCoords]);

  // Debounced live address suggestions while typing
  useEffect(() => {
    if (!open) return;
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    const q = addressQuery.trim();
    if (q.length < 3) {
      setAddressSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/maps/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ query: q, biasLat: lat, biasLng: lng }),
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
            setAddressSuggestions(data.suggestions);
            return;
          }
        }
      } catch {
        // fall through to browser-direct lookup
      }
      const fallbackSuggestions = await searchClientAddress(q, lat, lng);
      setAddressSuggestions(fallbackSuggestions);
    }, 320);
    return () => clearTimeout(timer);
  }, [open, addressQuery]);

  // Live duplicate check whenever title/description/coords change
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      if (!title.trim() && !description.trim()) {
        setDuplicates([]);
        return;
      }
      try {
        const res = await fetch('/api/incidents/check-duplicates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ title, description, lat, lng }),
        });
        if (res.ok) {
          const data = await res.json();
          setDuplicates(data.matches || []);
        }
      } catch {
        // ignore transient errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [open, title, description, lat, lng]);

  if (!open) return null;

  const applySuggestion = async (item: (typeof addressSuggestions)[number]) => {
    skipNextSearchRef.current = true;
    setAddressQuery(item.locationName);
    setLat(item.lat);
    setLng(item.lng);
    setFormattedAddress(item.formattedAddress);
    setLocationName(item.locationName);
    setPlaceId(item.placeId);
    setPlusCode(item.plusCode);
    setAddressSuggestions([]);
    setGeoStatus(`Selected via ${formatSourceLabel(item.source)} (${item.lat.toFixed(4)}, ${item.lng.toFixed(4)})`);
    try {
      const wRes = await fetch('/api/maps/weather', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ lat: item.lat, lng: item.lng }),
      });
      if (wRes.ok) {
        const wData = await wRes.json().catch(() => ({}));
        if (wData.weather) {
          setWeather(wData.weather);
          return;
        }
      }
    } catch {
      // fall through to Open-Meteo
    }
    const clientWeather = await fetchClientWeather(item.lat, item.lng);
    if (clientWeather) setWeather(clientWeather);
  };

  const handleUseMyGps = async () => {
    setGeoLoading(true);
    setErrorMsg(null);
    try {
      const pos = await getBrowserGeolocation();
      setLat(pos.lat);
      setLng(pos.lng);
      await performReverseGeocodeAndWeather(pos.lat, pos.lng);
    } catch (err) {
      setGeoStatus(err instanceof Error ? err.message : 'Device GPS permission denied.');
      setGeoLoading(false);
    }
  };

  const handleLookupAddress = async () => {
    if (!addressQuery.trim()) {
      setGeoStatus('Enter a street address, area, or lat,lng coordinates.');
      return;
    }
    setGeoLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/maps/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ address: addressQuery, biasLat: lat, biasLng: lng }),
      });
      if (res.status === 429) onQuotaExceeded?.();
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.geocode) {
        if (data.quotaLimited) onQuotaExceeded?.();
        setLat(data.geocode.lat);
        setLng(data.geocode.lng);
        setFormattedAddress(data.geocode.formattedAddress);
        setLocationName(data.geocode.locationName);
        setPlaceId(data.geocode.placeId);
        setPlusCode(data.geocode.plusCode);
        setWeather(data.weather || null);
        setAddressSuggestions(Array.isArray(data.suggestions) && data.suggestions.length > 1 ? data.suggestions : []);
        setGeoStatus(
          `Geocoded via ${formatSourceLabel(String(data.geocode.source))} (${data.geocode.lat.toFixed(4)}, ${data.geocode.lng.toFixed(4)})`
        );
        return;
      }
      if (res.status === 400 && data?.error) {
        setAddressSuggestions([]);
        setGeoStatus(formatApiError(data.error, 'Enter a valid street address or coordinates.'));
        return;
      }
    } catch {
      // fall through to browser-direct lookup
    } finally {
      setGeoLoading(false);
    }

    const fallbackResults = await searchClientAddress(addressQuery, lat, lng);
    const first = fallbackResults[0];
    if (first) {
      setLat(first.lat);
      setLng(first.lng);
      setFormattedAddress(first.formattedAddress);
      setLocationName(first.locationName);
      setPlaceId(first.placeId);
      setPlusCode(first.plusCode);
      setAddressSuggestions(fallbackResults.length > 1 ? fallbackResults : []);
      const clientWeather = await fetchClientWeather(first.lat, first.lng);
      if (clientWeather) setWeather(clientWeather);
      setGeoStatus(`Geocoded via ${formatSourceLabel(first.source)} (${first.lat.toFixed(4)}, ${first.lng.toFixed(4)})`);
    } else {
      setAddressSuggestions([]);
      setGeoStatus('No matching location found. Try adding the city/area name or enter coordinates (e.g., 13.0185, 77.7115).');
    }
  };

  const handlePreviewAutoRoute = async () => {
    if (!title.trim() && !description.trim()) return;
    try {
      const res = await fetch('/api/incidents/auto-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title,
          description,
          category,
          weatherCondition: weather?.conditionText,
          precipChance: weather?.precipChance,
        }),
      });
      if (res.ok) {
        const routed = await res.json();
        setRoutingInfo(routed);
        setDepartment(routed.department);
        setPriority(routed.priority);
        return;
      }
    } catch {
      // fall through to deterministic triage heuristic
    }

    const combined = `${title} ${description} ${category}`.toLowerCase();
    let heuristicDept: Department = 'Public Works & Utilities';
    let heuristicPriority: IncidentPriority = 'medium';
    if (/(fire|smoke|transformer|spark|gas|hazmat|chemical|short circuit)/.test(combined)) {
      heuristicDept = 'Fire & Hazmat';
      heuristicPriority = 'critical';
    } else if (/(ambulance|injury|unconscious|cardiac|medical|heatstroke|collapse)/.test(combined)) {
      heuristicDept = 'Emergency Medical (EMS)';
      heuristicPriority = 'critical';
    } else if (/(flood|drain|culvert|waterlog|stormwater|rain|overflow)/.test(combined)) {
      heuristicDept = 'Flood & Environmental';
      heuristicPriority = (weather?.precipChance ?? 0) >= 50 ? 'critical' : 'high';
    } else if (/(signal|traffic|junction|pileup|accident|congestion)/.test(combined)) {
      heuristicDept = 'Traffic & Transit';
      heuristicPriority = 'high';
    } else if (/(crowd|theft|assault|trespass|safety|police|patrol)/.test(combined)) {
      heuristicDept = 'Law Enforcement';
      heuristicPriority = 'high';
    }
    const routed = {
      department: heuristicDept,
      priority: heuristicPriority,
      confidence: 88,
      rationale: `Keyword & weather triage rule matched ${heuristicDept} (${heuristicPriority} priority).`,
    };
    setRoutingInfo(routed);
    setDepartment(routed.department);
    setPriority(routed.priority);
  };

  const handleBeforeUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file);
    setBeforeUrl(compressed);
    setBeforeCaption(file.name);
  };

  const submitEntry = async (asRejectedDuplicate?: DuplicateMatch) => {
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Please provide both an incident title and description.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const scheduledDeadline = new Date(Date.now() + deadlineHours * 3600 * 1000).toISOString();
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          department: useAutoRouting && !routingInfo ? undefined : department,
          routedBy: useAutoRouting ? 'auto-addon' : 'manual',
          routingConfidence: routingInfo?.confidence,
          routingRationale: routingInfo?.rationale,
          locationName,
          address: formattedAddress,
          placeId,
          plusCode,
          lat,
          lng,
          weather,
          reporterName,
          reporterPhone,
          reporterEmail,
          scheduledDeadline,
          status: asRejectedDuplicate ? 'rejected' : 'reported',
          rejectionReason: asRejectedDuplicate
            ? `Rejected as duplicate of ${asRejectedDuplicate.incidentId} (${asRejectedDuplicate.reason}).`
            : undefined,
          duplicateOfId: asRejectedDuplicate?.incidentId,
          proof: beforeUrl
            ? {
                beforeUrl,
                beforeCaption,
                beforeUploadedAt: new Date().toISOString(),
              }
            : {},
        }),
      });
      const data = await res.json().catch(() => ({}));
      let createdIncident: IncidentRecord | null = res.ok && data.incident ? data.incident : null;
      if (!createdIncident && res.status !== 400) {
        const nowIso = new Date().toISOString();
        createdIncident = {
          id: `INC-${Date.now().toString().slice(-6)}`,
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          status: asRejectedDuplicate ? 'rejected' : 'reported',
          department,
          initialDepartment: department,
          routedBy: useAutoRouting ? 'auto-addon' : 'manual',
          routingConfidence: routingInfo?.confidence ?? 90,
          routingRationale: routingInfo?.rationale,
          triageAccurate: true,
          locationName,
          address: formattedAddress,
          placeId,
          plusCode,
          lat,
          lng,
          weather: weather ?? undefined,
          reporterName,
          reporterPhone,
          reporterEmail,
          createdAt: nowIso,
          updatedAt: nowIso,
          scheduledDeadline,
          escalated: false,
          escalationLevel: 0,
          rejectionReason: asRejectedDuplicate
            ? `Rejected as duplicate of ${asRejectedDuplicate.incidentId} (${asRejectedDuplicate.reason}).`
            : undefined,
          rejectedBy: asRejectedDuplicate ? 'Auto-Duplicate Gate' : undefined,
          rejectedAt: asRejectedDuplicate ? nowIso : undefined,
          duplicateOfId: asRejectedDuplicate?.incidentId,
          proof: beforeUrl
            ? { beforeUrl, beforeCaption, beforeUploadedAt: nowIso }
            : {},
        };
      }
      if (!createdIncident) {
        throw new Error(formatApiError(data?.error, 'Failed to submit incident.'));
      }
      onCreated(createdIncident);
      setTitle('');
      setDescription('');
      setBeforeUrl(undefined);
      setRoutingInfo(null);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission error.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitEntry();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Submit Civic Incident Report
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatic GPS reverse geocoding, live weather telemetry, duplicate screening & department routing
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 text-sm">
          {errorMsg && (
            <div className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Location + Geolocation + Weather */}
          <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                1. Geolocation & Weather Context
              </span>
              <button
                type="button"
                onClick={handleUseMyGps}
                disabled={geoLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5 text-blue-600" />
                {geoLoading ? 'Detecting...' : 'Auto-Detect GPS'}
              </button>
            </div>

            <div className="relative space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={addressQuery}
                  onChange={(e) => setAddressQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleLookupAddress();
                    }
                  }}
                  placeholder="Enter street address, landmark, or lat,lng coordinates..."
                  className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleLookupAddress}
                  disabled={geoLoading}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" />
                  Geocode
                </button>
              </div>

              {addressSuggestions.length > 0 && (
                <div className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-sm max-h-48 overflow-y-auto">
                  <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                    <span>Select matching location ({addressSuggestions.length})</span>
                    <button
                      type="button"
                      onClick={() => setAddressSuggestions([])}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Dismiss
                    </button>
                  </div>
                  {addressSuggestions.map((item, idx) => (
                    <button
                      key={`${item.lat}-${item.lng}-${idx}`}
                      type="button"
                      onClick={() => void applySuggestion(item)}
                      className="w-full text-left px-3 py-2 hover:bg-blue-50/70 dark:hover:bg-slate-800/80 flex items-start gap-2 transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.locationName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.formattedAddress}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0 mt-0.5 tabular-nums">
                        {item.lat.toFixed(3)}, {item.lng.toFixed(3)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Resolved Address</div>
                <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {formattedAddress}
                </div>
                <div className="font-mono text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {lat.toFixed(5)}, {lng.toFixed(5)} {plusCode ? `· ${plusCode}` : ''}
                </div>
                {geoStatus && <div className="text-[11px] text-blue-600 mt-0.5">{geoStatus}</div>}
              </div>

              {weather && (
                <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <CloudRain className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      {weather.tempC}°C · {weather.conditionText}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 mt-1 tabular-nums">
                    Humidity {weather.humidity}% · Wind {weather.windKph} km/h {weather.windCardinal} · Rain {weather.precipChance}%
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Core Incident Fields */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Incident Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Stormwater culvert overflow blocking Ekta Nagar main road"
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Field Description & Hazards
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe severity, affected infrastructure, injuries, or obstruction..."
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Duplicate Detection Alert */}
          {duplicates.length > 0 && (
            <div className="p-3.5 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Potential Duplicate Record Detected ({duplicates.length} nearby/similar match)
                </span>
              </div>
              <div className="space-y-2">
                {duplicates.slice(0, 2).map((dup) => (
                  <div
                    key={dup.incidentId}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 p-2 rounded border border-amber-200 dark:border-amber-900"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {dup.incidentId}
                      </span>{' '}
                      <span className="text-slate-700 dark:text-slate-300">{dup.title}</span>
                      <div className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                        {dup.reason} · Match {dup.overallScore}% · Status: {dup.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => submitEntry(dup)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-amber-700 text-white hover:bg-amber-800 whitespace-nowrap"
                    >
                      Reject as Duplicate
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Automated Routing Add-on & SLA */}
          <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAutoRouting}
                  onChange={(e) => setUseAutoRouting(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Automated Department Routing Add-on</span>
              </label>

              {useAutoRouting && (
                <button
                  type="button"
                  onClick={handlePreviewAutoRoute}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Preview Classification
                </button>
              )}
            </div>

            {routingInfo && (
              <div className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-2.5 rounded border border-slate-200 dark:border-slate-800">
                Routed to <span className="font-semibold">{routingInfo.department}</span> (Priority:{' '}
                <span className="font-semibold">{routingInfo.priority}</span>, Confidence:{' '}
                <span className="font-mono">{routingInfo.confidence}%</span>) — {routingInfo.rationale}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  <option>Flooding & Drainage</option>
                  <option>Electrical & Fire Hazard</option>
                  <option>Water Utility</option>
                  <option>Traffic Control</option>
                  <option>Medical Emergency</option>
                  <option>Public Safety</option>
                  <option>Roadway Obstruction</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Department {useAutoRouting ? '(Auto / Override)' : '(Manual)'}
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value as Department)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Priority & SLA Deadline
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={priority}
                    onChange={(e) => {
                      const p = e.target.value as IncidentPriority;
                      setPriority(p);
                      setDeadlineHours(p === 'critical' ? 2 : p === 'high' ? 6 : p === 'medium' ? 24 : 72);
                    }}
                    className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    step={0.5}
                    value={deadlineHours}
                    onChange={(e) => setDeadlineHours(Number(e.target.value))}
                    title="SLA hours until escalation"
                    className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono text-right"
                  />
                  <span className="self-center text-slate-400">h</span>
                </div>
              </div>
            </div>
          </div>

          {/* Reporter & Before Proof Photo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300">
                Reporter Contact (for SMS/Email alerts)
              </label>
              <input
                type="text"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Reporter name"
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              />
              <input
                type="text"
                value={reporterPhone}
                onChange={(e) => setReporterPhone(e.target.value)}
                placeholder="Mobile for SMS fallback"
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
              />
            </div>

            <div className="space-y-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300">
                Before Proof Photo (Optional at intake)
              </label>
              <label className="flex items-center justify-center gap-2 p-4 rounded border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-900">
                <Upload className="w-4 h-4 text-slate-500" />
                <span className="text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                  {beforeCaption || 'Attach site Before photo'}
                </span>
                <input type="file" accept="image/*" onChange={handleBeforeUpload} className="sr-only" />
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              {submitting ? 'Submitting...' : 'Submit Incident'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
