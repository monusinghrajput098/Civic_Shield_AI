import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { IncidentRecord, ResourceAsset, UserResponder } from '../types/civic';
import { formatDeadlineCountdown } from '../lib/geoUtils';

interface LeafletOperationsMapProps {
  center: { lat: number; lng: number };
  zoom: number;
  incidents: IncidentRecord[];
  responders: UserResponder[];
  resources: ResourceAsset[];
  showResponders: boolean;
  showResources: boolean;
  onCameraChange: (center: { lat: number; lng: number }, zoom: number) => void;
  onSelectIncident: (incident: IncidentRecord) => void;
  onReportAtCoords?: (lat: number, lng: number) => void;
}

function colorForIncident(inc: IncidentRecord): string {
  if (inc.status === 'rejected') return '#64748B';
  if (inc.status === 'resolved' || inc.status === 'closed') return '#16A34A';
  if (inc.escalated || inc.priority === 'critical') return '#DC2626';
  if (inc.priority === 'high') return '#D97706';
  return '#2563EB';
}

function makeBadgeIcon(label: string, bg: string): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:#fff;border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-family:monospace;font-size:11px;font-weight:700;">${label}</div>`,
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function LeafletOperationsMap({
  center,
  zoom,
  incidents,
  responders,
  resources,
  showResponders,
  showResources,
  onCameraChange,
  onSelectIncident,
  onReportAtCoords,
}: LeafletOperationsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;
  const onSelectIncidentRef = useRef(onSelectIncident);
  onSelectIncidentRef.current = onSelectIncident;
  const onReportAtCoordsRef = useRef(onReportAtCoords);
  onReportAtCoordsRef.current = onReportAtCoords;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('moveend', () => {
      const c = map.getCenter();
      onCameraChangeRef.current({ lat: c.lat, lng: c.lng }, map.getZoom());
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      onReportAtCoordsRef.current?.(
        Number(ev.latlng.lat.toFixed(6)),
        Number(ev.latlng.lng.toFixed(6))
      );
    });

    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Sync external center/zoom changes (e.g., My GPS Location / Reset Sector)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const currentCenter = map.getCenter();
    const dist = Math.hypot(currentCenter.lat - center.lat, currentCenter.lng - center.lng);
    if (dist > 0.0005 || map.getZoom() !== zoom) {
      map.setView([center.lat, center.lng], zoom, { animate: true });
    }
  }, [center.lat, center.lng, zoom]);

  // Render markers into LayerGroup
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    incidents.forEach((inc, idx) => {
      const bg = colorForIncident(inc);
      const glyph = inc.escalated
        ? '!'
        : inc.status === 'resolved' || inc.status === 'closed'
        ? '✓'
        : String(idx + 1);
      const marker = L.marker([inc.lat, inc.lng], {
        icon: makeBadgeIcon(glyph, bg),
        zIndexOffset: inc.escalated ? 900 : 500,
      });

      const dl = formatDeadlineCountdown(inc.scheduledDeadline, inc.status);
      const container = document.createElement('div');
      container.style.minWidth = '210px';
      container.style.fontFamily = 'system-ui, sans-serif';
      container.innerHTML = `
        <div style="font-family:monospace;font-size:11px;color:#64748b;display:flex;justify-content:space-between;gap:8px;">
          <span>${escapeHtml(inc.id)}</span>
          <span style="color:${inc.escalated ? '#dc2626' : '#475569'};font-weight:600;">${escapeHtml(
            inc.status.replace('_', ' ')
          )}${inc.escalated ? ` · L${inc.escalationLevel}` : ''}</span>
        </div>
        <div style="font-size:13px;font-weight:600;color:#0f172a;margin:4px 0;">${escapeHtml(inc.title)}</div>
        <div style="font-size:11px;color:#475569;">${escapeHtml(inc.department)} · ${escapeHtml(inc.locationName)}</div>
        ${
          inc.weather
            ? `<div style="margin-top:6px;padding:4px 6px;background:#f1f5f9;border-radius:4px;font-size:11px;color:#334155;">${inc.weather.tempC}°C · ${escapeHtml(
                inc.weather.conditionText
              )} · ${inc.weather.windKph} km/h</div>`
            : ''
        }
        <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-family:monospace;font-size:11px;color:#64748b;">${escapeHtml(dl.label)}</span>
          <button type="button" data-open-inc="${escapeHtml(
            inc.id
          )}" style="background:#2563eb;color:#fff;border:none;border-radius:4px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer;">Open Case</button>
        </div>
      `;

      const btn = container.querySelector('[data-open-inc]');
      btn?.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectIncidentRef.current(inc);
      });

      marker.bindPopup(container);
      marker.addTo(group);
    });

    if (showResponders) {
      responders.forEach((resp) => {
        const marker = L.marker([resp.lat, resp.lng], {
          icon: makeBadgeIcon(escapeHtml(resp.avatarInitials), '#0F172A'),
          zIndexOffset: 300,
        });
        marker.bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;">
            <div style="font-family:monospace;font-size:11px;color:#64748b;">Responder · ${escapeHtml(resp.department)}</div>
            <div style="font-weight:600;margin:2px 0;">${escapeHtml(resp.name)}</div>
            <div style="color:#475569;font-size:11px;">${escapeHtml(resp.role)} · Net: ${escapeHtml(resp.internetStability)}</div>
            <div style="font-family:monospace;font-size:11px;margin-top:4px;">Risk Score: ${resp.riskScore}/100 · Tasks: ${resp.tasksCompleted}/${resp.tasksAssigned}</div>
          </div>`
        );
        marker.addTo(group);
      });
    }

    if (showResources) {
      resources.forEach((res) => {
        const marker = L.marker([res.lat, res.lng], {
          icon: makeBadgeIcon('R', '#0D9488'),
          zIndexOffset: 200,
        });
        marker.bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;">
            <div style="font-family:monospace;font-size:11px;color:#64748b;">Asset · ${escapeHtml(res.id)}</div>
            <div style="font-weight:600;margin:2px 0;">${escapeHtml(res.name)}</div>
            <div style="color:#475569;font-size:11px;">${escapeHtml(res.location)}</div>
            <div style="font-family:monospace;font-size:11px;margin-top:4px;">Load: ${res.currentLoad}/${res.capacity} · ${escapeHtml(res.status)}</div>
          </div>`
        );
        marker.addTo(group);
      });
    }
  }, [incidents, responders, resources, showResponders, showResources]);

  return <div ref={containerRef} className="w-full h-[540px] z-0" />;
}
