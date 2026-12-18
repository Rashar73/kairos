// ChargeLedger Grizzl-E relay
// A tiny OCPP 1.6J server on Cloudflare Workers. The Grizzl-E connects to it over a
// WebSocket, the relay records each charging session, and ChargeLedger reads the
// sessions back as JSON with a private key.
//
// Routes
//   wss://<host>/ocpp/<CHARGER_TOKEN>/<stationId>   charger connects here (it appends its own station id)
//   GET https://<host>/api/sessions?since=<id>       ChargeLedger reads sessions (header  X-Key: <READ_KEY>)
//   GET https://<host>/api/live                      current status only (same header)
//   GET https://<host>/                              plain health text

import { DurableObject } from "cloudflare:workers";

const TZ = "America/Toronto";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);

    if (req.method === "OPTIONS") return cors(env, req, new Response(null, { status: 204 }));

    // Charger WebSocket
    if (parts[0] === "ocpp") {
      if (!env.CHARGER_TOKEN || parts[1] !== env.CHARGER_TOKEN) return new Response("Not found", { status: 404 });
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
      const stationId = parts[2] || "grizzle";
      return stub(env).fetch(new Request("https://do/ws?station=" + encodeURIComponent(stationId), req));
    }

    // ChargeLedger reads
    if (parts[0] === "api") {
      const key = req.headers.get("X-Key") || url.searchParams.get("key");
      if (!env.READ_KEY || key !== env.READ_KEY) return cors(env, req, json({ error: "bad key" }, 401));
      const r = await stub(env).fetch(new Request("https://do/" + parts.slice(1).join("/") + url.search));
      return cors(env, req, r);
    }

    return new Response("ChargeLedger relay is running.\n", { headers: { "content-type": "text/plain" } });
  },
};

function stub(env) {
  return env.CHARGER.get(env.CHARGER.idFromName("home"));
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

function cors(env, req, res) {
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get("Origin");
  const h = new Headers(res.headers);
  if (origin && allowed.includes(origin)) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Allow-Headers", "X-Key");
    h.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    h.set("Vary", "Origin");
  }
  return new Response(res.body, { status: res.status, headers: h });
}

// "MM-DD HH:MM" in Ontario time, the same shape ChargeLedger's session list uses.
function localStamp(iso) {
  const d = new Date(iso);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return { year: +p.year, stamp: `${p.month}-${p.day} ${p.hour}:${p.minute}` };
}

// Pull Wh and W out of an OCPP MeterValues sampledValue list.
function readSamples(meterValue) {
  const out = {};
  for (const mv of meterValue || []) {
    for (const s of mv.sampledValue || []) {
      const m = s.measurand || "Energy.Active.Import.Register";
      let v = parseFloat(s.value);
      if (!isFinite(v)) continue;
      const kilo = (s.unit || "").toLowerCase().startsWith("k");
      if (m === "Energy.Active.Import.Register") out.wh = kilo ? v * 1000 : v;
      else if (m === "Power.Active.Import") out.w = kilo ? v * 1000 : v;
      else if (m === "Current.Import") out.a = v;
      else if (m === "Voltage") out.v = v;
    }
  }
  return out;
}

export class Charger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx INTEGER UNIQUE,
      start_iso TEXT, stop_iso TEXT,
      meter_start REAL, meter_stop REAL,
      last_wh REAL,
      reason TEXT
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`);
    this.upstream = null;
  }

  get(k, d = null) {
    const r = this.sql.exec("SELECT v FROM kv WHERE k = ?", k).toArray()[0];
    return r ? JSON.parse(r.v) : d;
  }
  set(k, v) {
    this.sql.exec("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v));
  }
  live(patch) {
    const cur = this.get("live", {});
    this.set("live", { ...cur, ...patch, seen: new Date().toISOString() });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      const pair = new WebSocketPair();
      // One charger at a time: drop any stale socket left from a reconnect.
      for (const old of this.ctx.getWebSockets()) try { old.close(1012, "replaced"); } catch {}
      const station = url.searchParams.get("station");
      this.ctx.acceptWebSocket(pair[1], [station]);
      this.set("station", station);
      this.live({ connected: true });
      const proto = (req.headers.get("Sec-WebSocket-Protocol") || "").split(",").map((s) => s.trim());
      const headers = proto.includes("ocpp1.6") ? { "Sec-WebSocket-Protocol": "ocpp1.6" } : {};
      return new Response(null, { status: 101, webSocket: pair[0], headers });
    }
    if (url.pathname === "/sessions") {
      const since = parseInt(url.searchParams.get("since") || "0", 10) || 0;
      return json({ sessions: this.listSessions(since), live: this.liveView() });
    }
    if (url.pathname === "/live") return json({ live: this.liveView() });
    return json({ error: "not found" }, 404);
  }

  listSessions(since) {
    const rows = this.sql.exec("SELECT * FROM sessions WHERE id > ? ORDER BY id", since).toArray();
    return rows.map((r) => {
      const { year, stamp } = localStamp(r.start_iso);
      const endWh = r.meter_stop ?? r.last_wh ?? r.meter_start;
      const kwh = Math.max(0, (endWh - r.meter_start) / 1000);
      const endIso = r.stop_iso || new Date().toISOString();
      const secs = Math.max(0, Math.round((Date.parse(endIso) - Date.parse(r.start_iso)) / 1000));
      return { id: r.id, year, start: stamp, startIso: r.start_iso, secs, kwh: +kwh.toFixed(3), open: !r.stop_iso };
    });
  }

  liveView() {
    const l = this.get("live", {});
    const open = this.sql.exec("SELECT * FROM sessions WHERE stop_iso IS NULL ORDER BY id DESC LIMIT 1").toArray()[0];
    if (open) {
      l.sessionKwh = +(Math.max(0, ((open.last_wh ?? open.meter_start) - open.meter_start) / 1000)).toFixed(3);
      l.sessionStart = open.start_iso;
    }
    l.connected = this.ctx.getWebSockets().length > 0;
    return l;
  }

  // ---- OCPP ----
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string") return;
    await this.forwardUp(raw);
    let msg;
    try {
      msg = JSON.parse(raw.replace(/"configurationKey":\]/g, '"configurationKey":[]'));
    } catch {
      return; // the Grizzl-E sometimes sends broken frames; ignore them instead of dropping the link
    }
    const [type, id, action, payload] = msg;
    if (type === 3 || type === 4) return; // replies to our own calls
    if (type !== 2) return;
    let res = {};
    try {
      res = await this.handle(action, payload || {}, ws);
    } catch (e) {
      ws.send(JSON.stringify([4, id, "InternalError", String(e && e.message), {}]));
      return;
    }
    ws.send(JSON.stringify([3, id, res]));
  }

  async handle(action, p, ws) {
    const now = new Date().toISOString();
    switch (action) {
      case "BootNotification":
        this.live({ model: p.chargePointModel, vendor: p.chargePointVendor, firmware: p.firmwareVersion, booted: now });
        return { status: "Accepted", currentTime: now, interval: 300 };
      case "Heartbeat":
        this.live({});
        return { currentTime: now };
      case "StatusNotification": {
        this.live({ status: p.status, error: p.errorCode !== "NoError" ? p.errorCode : null });
        // Some Grizzl-E setups wait for the server to authorize a plugged-in car.
        if (p.status === "Preparing" && this.env.AUTO_START !== "false") {
          this.ctx.storage.setAlarm(Date.now() + 15000);
          this.set("pendingStart", { connectorId: p.connectorId || 1 });
        }
        return {};
      }
      case "Authorize":
        return { idTagInfo: { status: "Accepted" } };
      case "StartTransaction": {
        this.set("pendingStart", null);
        let tx = this.get("nextTx", 1);
        this.set("nextTx", tx + 1);
        this.sql.exec(
          "INSERT INTO sessions (tx, start_iso, meter_start, last_wh) VALUES (?, ?, ?, ?)",
          tx, p.timestamp || now, Number(p.meterStart) || 0, Number(p.meterStart) || 0
        );
        this.live({ status: "Charging" });
        return { transactionId: tx, idTagInfo: { status: "Accepted" } };
      }
      case "MeterValues": {
        const s = readSamples(p.meterValue);
        if (s.wh != null && p.transactionId != null)
          this.sql.exec("UPDATE sessions SET last_wh = ? WHERE tx = ? AND stop_iso IS NULL", s.wh, p.transactionId);
        this.live({ watts: s.w ?? null, amps: s.a ?? null, volts: s.v ?? null });
        return {};
      }
      case "StopTransaction": {
        const s = readSamples(p.transactionData);
        this.sql.exec(
          "UPDATE sessions SET stop_iso = ?, meter_stop = ?, reason = ? WHERE tx = ?",
          p.timestamp || now, Number(p.meterStop ?? s.wh) || null, p.reason || null, p.transactionId
        );
        this.live({ watts: 0, amps: 0, status: "Finishing" });
        return { idTagInfo: { status: "Accepted" } };
      }
      case "DataTransfer":
        return { status: "Accepted" };
      case "FirmwareStatusNotification":
      case "DiagnosticsStatusNotification":
        return {};
      default:
        return {};
    }
  }

  async alarm() {
    const pending = this.get("pendingStart");
    if (!pending) return;
    this.set("pendingStart", null);
    const ws = this.ctx.getWebSockets()[0];
    if (!ws) return;
    ws.send(JSON.stringify([2, "rs-" + Date.now(), "RemoteStartTransaction", { connectorId: pending.connectorId, idTag: "chargeledger" }]));
  }

  async webSocketClose(ws, code) {
    this.live({ connected: false });
    try { ws.close(code, "bye"); } catch {}
    if (this.upstream) try { this.upstream.close(); } catch {}
    this.upstream = null;
  }
  async webSocketError() {
    this.live({ connected: false });
  }

  // ---- Optional: keep the Grizzl-E Connect app fed ----
  // When UPSTREAM_URL is set, every frame from the charger is copied to United Chargers' own
  // server. Its replies and any commands it sends are ignored, so it can't change the charger.
  async forwardUp(raw) {
    const base = this.env.UPSTREAM_URL;
    if (!base) return;
    try {
      if (!this.upstream) {
        const station = this.get("station", "grizzle");
        const target = base.replace(/^ws/, "http").replace(/\/?$/, "/") + encodeURIComponent(station);
        const headers = { Upgrade: "websocket", "Sec-WebSocket-Protocol": "ocpp1.6" };
        if (this.env.UPSTREAM_AUTH) headers.Authorization = "Basic " + btoa(station + ":" + this.env.UPSTREAM_AUTH);
        const r = await fetch(target, { headers });
        if (!r.webSocket) return;
        r.webSocket.accept();
        r.webSocket.addEventListener("close", () => (this.upstream = null));
        r.webSocket.addEventListener("error", () => (this.upstream = null));
        this.upstream = r.webSocket;
      }
      this.upstream.send(raw);
    } catch {
      this.upstream = null;
    }
  }
}
