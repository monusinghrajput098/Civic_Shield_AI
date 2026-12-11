import { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  CloudRain,
  Compass,
  Crosshair,
  Layers,
  Navigation,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import type { IncidentRecord, ResourceAsset, UserResponder } from '../types/civic';
import { formatDeadlineCountdown, getBrowserGeolocation } from '../lib/geoUtils';
import { LeafletOperationsMap } from './LeafletOperationsMap';

interface LiveOperationsMapProps {
  mapsApiKey: string;
  incidents: IncidentRecord[];
  responders: UserResponder[];
  resources: ResourceAsset[];
  onSelectIncident: (incident: IncidentRecord) => void;
  onReportAtCoords?: (lat: number, lng: number) => void;
}

type SelectedPin =
  | { kind: 'incident'; item: IncidentRecord }
  | { kind: 'responder'; item: UserResponder }
  | { kind: 'resource'; item: ResourceAsset };

function pinColorsForIncident(inc: IncidentRecord): { bg: string; border: string; glyph: string } {
  if (inc.status === 'rejected') {
    return { bg: '#64748B', border: '#334155', glyph: '#F8FAFC' };
  }
  if (inc.status === 'resolved' || inc.status === 'closed') {
    return { bg: '#16A34A', border: '#14532D', glyph: '#FFFFFF' };
  }
  if (inc.escalated || inc.priority === 'critical') {
    return { bg: '#DC2626', border: '#7F1D1D', glyph: '#FFFFFF' };
  }
  if (inc.priority === 'high') {
    return { bg: '#D97706', border: '#78350F', glyph: '#FFFFFF' };
  }
  return { bg: '#2563EB', border: '#1E3A8A', glyph: '#FFFFFF' };
}

type AdvancedMarkerInstance = NonNullable<ReturnType<typeof useAdvancedMarkerRef>[1]>;

interface MarkerWithAnchorProps {
  position: { lat: number; lng: number };
  title: string;
  zIndex: number;
  background: string;
  borderColor: string;
  glyphColor: string;
  glyphText: string;
  onSelect: (marker: AdvancedMarkerInstance) => void;
}

function MarkerWithAnchor({
  position,
  title,
  zIndex,
  background,
  borderColor,
  glyphColor,
  glyphText,
  onSelect,
}: MarkerWithAnchorProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <AdvancedMarker
      ref={markerRef}
      position={position}
      title={title}
      zIndex={zIndex}
      onClick={() => {
        if (marker) onSelect(marker);
      }}
    >
      <Pin
        background={background}
        borderColor={borderColor}
        glyphColor={glyphColor}
        glyphText={glyphText}
      />
    </AdvancedMarker>
  );
}

export function LiveOperationsMap({
  mapsApiKey,
  incidents,
  responders,
  resources,
  onSelectIncident,
  onReportAtCoords,
}: LiveOperationsMapProps) {
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: 13.012,
    lng: 77.707,
  });
  const [zoom, setZoom] = useState<number>(13);
  const [showIncidents, setShowIncidents] = useState(true);
  const [showResponders, setShowResponders] = useState(true);
  const [showResources, setShowResources] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'escalated' | 'resolved'>('all');

  const [mapEngine, setMapEngine] = useState<'google' | 'osm'>(
    mapsApiKey ? 'google' : 'osm'
  );
  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);
  const [anchorMarker, setAnchorMarker] = useState<AdvancedMarkerInstance | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!mapsApiKey) {
      setMapEngine('osm');
    }
  }, [mapsApiKey]);

  // If Google Maps triggers quota/auth failure, automatically switch to keyless OpenStreetMap
  useEffect(() => {
    const onQuota = () => setMapEngine('osm');
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const visibleIncidents = incidents.filter((inc) => {
    if (!showIncidents) return false;
    if (statusFilter === 'active') {
      return ['reported', 'acknowledged', 'dispatched', 'on_scene'].includes(inc.status);
    }
    if (statusFilter === 'escalated') return inc.escalated;
    if (statusFilter === 'resolved') return inc.status === 'resolved' || inc.status === 'closed';
    return inc.status !== 'rejected';
  });

  const handleLocateMe = useCallback(async () => {
    setLocating(true);
    setGeoMessage(null);
    try {
      const coords = await getBrowserGeolocation();
      setCenter({ lat: coords.lat, lng: coords.lng });
      setZoom(15);
      setGeoMessage(`Centered at GPS (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}) ±${coords.accuracy}m`);
    } catch (err) {
      setGeoMessage(err instanceof Error ? err.message : 'Unable to fetch device GPS.');
    } finally {
      setLocating(false);
    }
  }, []);

  const useGoogleEngine = Boolean(mapsApiKey) && mapEngine === 'google';

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Geospatial Operations Map
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track incident progress, field responders, resource capacity, and local weather. Click any marker to inspect or click the map to pin a new report.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setMapEngine('osm')}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                  !useGoogleEngine
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                OpenStreetMap (Keyless)
              </button>
              {mapsApiKey && (
                <button
                  type="button"
                  onClick={() => setMapEngine('google')}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                    useGoogleEngine
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Google Maps
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Crosshair className="w-3.5 h-3.5 text-blue-600" />
              {locating ? 'Locating...' : 'My GPS Location'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCenter({ lat: 13.012, lng: 77.707 });
                setZoom(13);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-slate-500" />
              Reset Sector
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              [
                ['all', 'All Active'],
                ['active', 'In Progress'],
                ['escalated', 'Escalated'],
                ['resolved', 'Resolved'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === val
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 font-medium text-slate-500">
              <Layers className="w-3.5 h-3.5" />
              Layers:
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={(e) => setShowIncidents(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Incidents ({visibleIncidents.length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showResponders}
                onChange={(e) => setShowResponders(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Responders ({responders.length})</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showResources}
                onChange={(e) => setShowResources(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Assets ({resources.length})</span>
            </label>
          </div>
        </div>

        {geoMessage && (
          <div className="mt-2 text-xs text-slate-600 dark:text-slate-300 font-mono">
            {geoMessage}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {!useGoogleEngine ? (
          <LeafletOperationsMap
            center={center}
            zoom={zoom}
            incidents={visibleIncidents}
            responders={responders}
            resources={resources}
            showResponders={showResponders}
            showResources={showResources}
            onCameraChange={(nextCenter, nextZoom) => {
              setCenter(nextCenter);
              setZoom(nextZoom);
            }}
            onSelectIncident={onSelectIncident}
            onReportAtCoords={onReportAtCoords}
          />
        ) : (
          <div className="w-full h-[540px] relative">
            <APIProvider apiKey={mapsApiKey} libraries={['marker']} language="en" region="IN">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                center={center}
                zoom={zoom}
                onCameraChanged={(ev) => {
                  setCenter(ev.detail.center);
                  setZoom(ev.detail.zoom);
                }}
                onClick={(ev) => {
                  if (ev.detail.latLng && onReportAtCoords) {
                    const { lat, lng } = ev.detail.latLng;
                    onReportAtCoords(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
                  }
                }}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                {visibleIncidents.map((inc, idx) => {
                  const colors = pinColorsForIncident(inc);
                  return (
                    <MarkerWithAnchor
                      key={inc.id}
                      position={{ lat: inc.lat, lng: inc.lng }}
                      title={`${inc.id}: ${inc.title}`}
                      zIndex={inc.escalated ? 900 + idx : 500 + idx}
                      background={colors.bg}
                      borderColor={colors.border}
                      glyphColor={colors.glyph}
                      glyphText={inc.escalated ? '!' : inc.status === 'resolved' || inc.status === 'closed' ? '✓' : String(idx + 1)}
                      onSelect={(marker) => {
                        setAnchorMarker(marker);
                        setSelectedPin({ kind: 'incident', item: inc });
                      }}
                    />
                  );
                })}

                {showResponders &&
                  responders.map((resp, idx) => (
                    <MarkerWithAnchor
                      key={resp.id}
                      position={{ lat: resp.lat, lng: resp.lng }}
                      title={`${resp.name} (${resp.role})`}
                      zIndex={300 + idx}
                      background="#0F172A"
                      borderColor="#475569"
                      glyphColor="#F8FAFC"
                      glyphText={resp.avatarInitials}
                      onSelect={(marker) => {
                        setAnchorMarker(marker);
                        setSelectedPin({ kind: 'responder', item: resp });
                      }}
                    />
                  ))}

                {showResources &&
                  resources.map((res, idx) => (
                    <MarkerWithAnchor
                      key={res.id}
                      position={{ lat: res.lat, lng: res.lng }}
                      title={`${res.name} (${res.currentLoad}/${res.capacity})`}
                      zIndex={200 + idx}
                      background="#0D9488"
                      borderColor="#115E59"
                      glyphColor="#FFFFFF"
                      glyphText="R"
                      onSelect={(marker) => {
                        setAnchorMarker(marker);
                        setSelectedPin({ kind: 'resource', item: res });
                      }}
                    />
                  ))}

                {selectedPin && anchorMarker && (
                  <InfoWindow
                    anchor={anchorMarker}
                    onCloseClick={() => {
                      setSelectedPin(null);
                      setAnchorMarker(null);
                    }}
                  >
                    <div className="min-w-[240px] max-w-[300px] text-slate-900 p-1 space-y-2">
                      {selectedPin.kind === 'incident' && (
                        <>
                          <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500">
                            <span>{selectedPin.item.id}</span>
                            <span className={selectedPin.item.escalated ? 'text-red-600 font-semibold' : ''}>
                              {selectedPin.item.status.replace('_', ' ')}
                              {selectedPin.item.escalated ? ` · L${selectedPin.item.escalationLevel}` : ''}
                            </span>
                          </div>
                          <p className="text-sm font-semibold leading-snug">{selectedPin.item.title}</p>
                          <p className="text-xs text-slate-600">
                            {selectedPin.item.department} · {selectedPin.item.locationName}
                          </p>
                          {selectedPin.item.weather && (
                            <div className="flex items-center gap-1.5 text-xs text-slate-700 bg-slate-100 rounded px-2 py-1">
                              <CloudRain className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span>
                                {selectedPin.item.weather.tempC}°C · {selectedPin.item.weather.conditionText} ·{' '}
                                {selectedPin.item.weather.windKph} km/h
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between pt-1 text-xs">
                            <span className="font-mono text-slate-500">
                              {formatDeadlineCountdown(selectedPin.item.scheduledDeadline, selectedPin.item.status).label}
                            </span>
                            <button
                              type="button"
                              onClick={() => onSelectIncident(selectedPin.item)}
                              className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700"
                            >
                              Open Case
                            </button>
                          </div>
                        </>
                      )}

                      {selectedPin.kind === 'responder' && (
                        <>
                          <div className="text-xs font-mono text-slate-500">Responder · {selectedPin.item.department}</div>
                          <p className="text-sm font-semibold">{selectedPin.item.name}</p>
                          <p className="text-xs text-slate-600">
                            {selectedPin.item.role} · Net: {selectedPin.item.internetStability}
                          </p>
                          <p className="text-xs font-mono text-slate-700">
                            Risk Score: {selectedPin.item.riskScore}/100 · Completed: {selectedPin.item.tasksCompleted}/{selectedPin.item.tasksAssigned}
                          </p>
                        </>
                      )}

                      {selectedPin.kind === 'resource' && (
                        <>
                          <div className="text-xs font-mono text-slate-500">Asset · {selectedPin.item.id}</div>
                          <p className="text-sm font-semibold">{selectedPin.item.name}</p>
                          <p className="text-xs text-slate-600">{selectedPin.item.location}</p>
                          <p className="text-xs font-mono text-slate-700">
                            Load: {selectedPin.item.currentLoad}/{selectedPin.item.capacity} · {selectedPin.item.status}
                          </p>
                        </>
                      )}
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        )}

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
              Critical / Escalated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              High Priority
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-blue-600" />
              Active Standard
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-teal-600" />
              Resource Unit
            </span>
          </div>
          <span className="font-mono text-slate-500">
            Click anywhere on map to pre-fill incident coordinates
          </span>
        </div>
      </div>
    </div>
  );
}
