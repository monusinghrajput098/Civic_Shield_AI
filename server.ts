import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { civicStore } from './server/store.js';
import {
  fetchCurrentWeather,
  QuotaExceededError,
  reverseGeocodeCoords,
  searchAddressSuggestions,
} from './server/services/mapsProxy.js';
import { classifyAndRouteIncident, queryResponderAgent } from './server/services/geminiService.js';
import type { AgentType, Department, IncidentPriority } from './src/types/civic.js';

const PORT = Number(process.env.PORT) || 3000;

function computeDefaultDeadlineIso(priority: IncidentPriority): string {
  const hoursByPriority: Record<IncidentPriority, number> = {
    critical: 2,
    high: 6,
    medium: 24,
    low: 72,
  };
  const hours = hoursByPriority[priority] ?? 24;
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const mapsApiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({ mapsApiKey });
  });

  app.get('/api/workspace', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(civicStore.getSnapshot());
  });

  app.post('/api/maps/reverse-geocode', async (req, res) => {
    try {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: 'Valid lat and lng numbers are required.' });
        return;
      }
      const [geo, weather] = await Promise.all([
        reverseGeocodeCoords(lat, lng),
        fetchCurrentWeather(lat, lng),
      ]);
      res.json({ geocode: geo, weather, quotaLimited: Boolean(geo.quotaLimited) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Reverse geocode failed' });
    }
  });

  app.post('/api/maps/geocode', async (req, res) => {
    try {
      const address = String(req.body?.address || '').trim();
      const biasLat = typeof req.body?.biasLat === 'number' ? req.body.biasLat : 13.012;
      const biasLng = typeof req.body?.biasLng === 'number' ? req.body.biasLng : 77.707;
      if (!address) {
        res.status(400).json({ error: 'Please enter a street address, landmark, or lat,lng coordinates.' });
        return;
      }
      const suggestions = await searchAddressSuggestions(address, biasLat, biasLng);
      const geo = suggestions[0];
      if (!geo) {
        res.status(404).json({
          error: 'No matching location found. Try adding the city/area name or enter coordinates (e.g., 13.0185, 77.7115).',
        });
        return;
      }
      const weather = await fetchCurrentWeather(geo.lat, geo.lng);
      res.json({ geocode: geo, suggestions, weather, quotaLimited: Boolean(geo.quotaLimited) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Geocode failed' });
    }
  });

  app.post('/api/maps/search', async (req, res) => {
    try {
      const query = String(req.body?.query || '').trim();
      const biasLat = typeof req.body?.biasLat === 'number' ? req.body.biasLat : 13.012;
      const biasLng = typeof req.body?.biasLng === 'number' ? req.body.biasLng : 77.707;
      if (query.length < 2) {
        res.json({ suggestions: [] });
        return;
      }
      const suggestions = await searchAddressSuggestions(query, biasLat, biasLng);
      res.json({ suggestions });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  app.post('/api/maps/weather', async (req, res) => {
    try {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: 'Valid lat and lng numbers are required.' });
        return;
      }
      const weather = await fetchCurrentWeather(lat, lng);
      res.json({ weather });
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        res.status(429).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Weather lookup failed' });
    }
  });

  app.post('/api/incidents/check-duplicates', (req, res) => {
    const title = String(req.body?.title || '');
    const description = String(req.body?.description || '');
    const lat = Number(req.body?.lat ?? 13.0185);
    const lng = Number(req.body?.lng ?? 77.7115);
    const excludeId = req.body?.excludeId ? String(req.body.excludeId) : undefined;
    const matches = civicStore.detectDuplicates({ title, description, lat, lng, excludeId });
    res.json({ matches });
  });

  app.post('/api/incidents/auto-route', async (req, res) => {
    try {
      const title = String(req.body?.title || '');
      const description = String(req.body?.description || '');
      const category = String(req.body?.category || 'General');
      const weatherCondition = req.body?.weatherCondition ? String(req.body.weatherCondition) : undefined;
      const precipChance = typeof req.body?.precipChance === 'number' ? req.body.precipChance : undefined;
      const result = await classifyAndRouteIncident({
        title,
        description,
        category,
        weatherCondition,
        precipChance,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Auto-routing failed' });
    }
  });

  app.post('/api/incidents', async (req, res) => {
    try {
      const body = req.body ?? {};
      const snapshot = civicStore.getSnapshot();
      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      if (!title || !description) {
        res.status(400).json({ error: 'Title and description are required.' });
        return;
      }

      const lat = Number(body.lat ?? 13.0185);
      const lng = Number(body.lng ?? 77.7115);

      let weather = body.weather;
      if (!weather) {
        try {
          weather = await fetchCurrentWeather(lat, lng);
        } catch {
          weather = undefined;
        }
      }

      let department: Department = body.department || 'Public Works & Utilities';
      let priority: IncidentPriority = body.priority || 'medium';
      let routedBy: 'auto-addon' | 'manual' = body.routedBy === 'manual' ? 'manual' : 'auto-addon';
      let routingConfidence = Number(body.routingConfidence ?? 90);
      let routingRationale = body.routingRationale ? String(body.routingRationale) : undefined;

      if (snapshot.settings.autoRoutingAddonEnabled && body.routedBy !== 'manual') {
        const routed = await classifyAndRouteIncident({
          title,
          description,
          category: String(body.category || 'Civic Hazard'),
          weatherCondition: weather?.conditionText,
          precipChance: weather?.precipChance,
        });
        department = body.department || routed.department;
        priority = body.priority || routed.priority;
        routingConfidence = routed.confidence;
        routingRationale = routed.rationale;
        routedBy = 'auto-addon';
      }

      // Find best available responder in the routed department if not specified
      let assignedUserId: string | undefined = body.assignedUserId;
      let assignedUserName: string | undefined = body.assignedUserName;
      if (!assignedUserId && body.status !== 'rejected') {
        const deptResponder =
          snapshot.responders.find((r) => r.department === department && r.status !== 'off_duty') ||
          snapshot.responders[0];
        if (deptResponder) {
          assignedUserId = deptResponder.id;
          assignedUserName = deptResponder.name;
        }
      }

      const scheduledDeadline = body.scheduledDeadline || computeDefaultDeadlineIso(priority);

      const created = civicStore.createIncident({
        title,
        description,
        category: String(body.category || 'Civic Hazard'),
        priority,
        status: body.status || 'reported',
        department,
        initialDepartment: department,
        routedBy,
        routingConfidence,
        routingRationale,
        triageAccurate: true,
        locationName: String(body.locationName || 'Field Sector'),
        address: String(body.address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`),
        placeId: body.placeId,
        plusCode: body.plusCode,
        lat,
        lng,
        weather,
        reporterName: String(body.reporterName || 'Field Reporter'),
        reporterPhone: String(body.reporterPhone || '+91-98450-00000'),
        reporterEmail: String(body.reporterEmail || 'kvinay212005@gmail.com'),
        assignedUserId,
        assignedUserName,
        scheduledDeadline,
        escalated: false,
        escalationLevel: 0,
        rejectionReason: body.rejectionReason,
        rejectedBy: body.status === 'rejected' ? String(body.rejectedBy || 'Auto-Duplicate Gate') : undefined,
        rejectedAt: body.status === 'rejected' ? new Date().toISOString() : undefined,
        duplicateOfId: body.duplicateOfId,
        proof: body.proof || {},
      });

      res.status(201).json({ incident: created, snapshot: civicStore.getSnapshot() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create incident' });
    }
  });

  app.patch('/api/incidents/:id', (req, res) => {
    const id = req.params.id;
    const patch = req.body ?? {};
    const updated = civicStore.updateIncident(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    res.json({ incident: updated, snapshot: civicStore.getSnapshot() });
  });

  app.post('/api/incidents/:id/escalate', (req, res) => {
    const updated = civicStore.escalateIncidentManually(req.params.id, req.body?.note);
    if (!updated) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    res.json({ incident: updated, snapshot: civicStore.getSnapshot() });
  });

  app.post('/api/sla/sweep', (_req, res) => {
    const result = civicStore.runSlaEscalationSweep();
    res.json({ ...result, snapshot: civicStore.getSnapshot() });
  });

  app.post('/api/alerts', (req, res) => {
    const body = req.body ?? {};
    if (!body.title || !body.message) {
      res.status(400).json({ error: 'Alert title and message are required.' });
      return;
    }
    const alert = civicStore.createAlert({
      title: String(body.title),
      message: String(body.message),
      severity: body.severity || 'moderate',
      channel: body.channel || 'Multi-Channel',
      incidentId: body.incidentId,
      recipientCount: Number(body.recipientCount ?? 40),
      deliveredCount: Number(body.deliveredCount ?? 38),
      smsFallbackCount: Number(body.smsFallbackCount ?? 0),
      expiresAt: body.expiresAt || new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
    });
    res.status(201).json({ alert, snapshot: civicStore.getSnapshot() });
  });

  app.post('/api/sms/send', (req, res) => {
    const body = req.body ?? {};
    if (!body.phone || !body.message) {
      res.status(400).json({ error: 'Recipient phone and message are required.' });
      return;
    }
    const sms = civicStore.dispatchSms({
      recipientName: String(body.recipientName || 'Field Recipient'),
      phone: String(body.phone),
      message: String(body.message),
      reason: body.reason || 'manual_fallback',
      incidentId: body.incidentId,
    });
    res.status(201).json({ sms, snapshot: civicStore.getSnapshot() });
  });

  app.patch('/api/responders/:id', (req, res) => {
    const updated = civicStore.updateResponder(req.params.id, req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Responder not found.' });
      return;
    }
    res.json({ responder: updated, snapshot: civicStore.getSnapshot() });
  });

  app.patch('/api/settings', (req, res) => {
    const settings = civicStore.updateSettings(req.body ?? {});
    res.json({ settings, snapshot: civicStore.getSnapshot() });
  });

  app.post('/api/agents/chat', async (req, res) => {
    try {
      const agentType = (req.body?.agentType || 'coordinator') as AgentType;
      const message = String(req.body?.message || '').trim();
      if (!message) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }
      const snapshot = civicStore.getSnapshot();
      const { reply, modelUsed } = await queryResponderAgent(agentType, message, snapshot);
      civicStore.addAgentConversation(agentType, message, reply);
      res.json({ reply, modelUsed, snapshot: civicStore.getSnapshot() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Agent request failed';
      res.status(500).json({ error: message });
    }
  });

  // Periodic background SLA escalation monitor (every 60 seconds)
  setInterval(() => {
    const snap = civicStore.getSnapshot();
    if (snap.settings.autoEscalationEnabled) {
      civicStore.runSlaEscalationSweep();
    }
  }, 60_000);

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicShield AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
