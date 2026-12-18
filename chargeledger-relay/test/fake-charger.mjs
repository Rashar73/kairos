// Pretends to be a Grizzl-E: connects, boots, charges 2.5 kWh, stops, then reads the sessions back.
// Usage: BASE=http://127.0.0.1:8787 TOKEN=testtoken KEY=testkey node test/fake-charger.mjs
import WebSocket from "ws";
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const TOKEN = process.env.TOKEN || "testtoken", KEY = process.env.KEY || "testkey";
const ws = new WebSocket(BASE.replace(/^http/, "ws") + `/ocpp/${TOKEN}/GRS-TEST01`, "ocpp1.6");
let n = 0; const waiting = new Map(); const got = [];
const call = (action, p) => new Promise((res) => { const id = "m" + ++n; waiting.set(id, res); ws.send(JSON.stringify([2, id, action, p])); });
ws.on("message", (d) => { const m = JSON.parse(d); if (m[0] === 3 && waiting.has(m[1])) { waiting.get(m[1])(m[2]); waiting.delete(m[1]); } else got.push(m); });
ws.on("open", async () => {
  console.log("protocol:", ws.protocol);
  console.log("boot:", await call("BootNotification", { chargePointVendor: "United Chargers", chargePointModel: "GRS-48A" }));
  ws.send('[3,"x",{"configurationKey":],"unknownKey":[]}]'); // broken frame like the real firmware
  await call("StatusNotification", { connectorId: 1, status: "Preparing", errorCode: "NoError" });
  const t0 = new Date(Date.now() - 3600e3).toISOString();
  const st = await call("StartTransaction", { connectorId: 1, idTag: "chargeledger", meterStart: 100000, timestamp: t0 });
  console.log("start:", st);
  await call("MeterValues", { connectorId: 1, transactionId: st.transactionId, meterValue: [{ timestamp: new Date().toISOString(), sampledValue: [
    { value: "101200", measurand: "Energy.Active.Import.Register", unit: "Wh" }, { value: "7.6", measurand: "Power.Active.Import", unit: "kW" }] }] });
  let live = await (await fetch(BASE + "/api/live", { headers: { "X-Key": KEY } })).json();
  console.log("live mid-session:", JSON.stringify(live));
  await call("StopTransaction", { transactionId: st.transactionId, meterStop: 102500, timestamp: new Date().toISOString(), reason: "EVDisconnected" });
  const r = await fetch(BASE + "/api/sessions", { headers: { "X-Key": KEY, Origin: "https://rashar73.github.io" } });
  console.log("cors:", r.headers.get("access-control-allow-origin"));
  console.log("sessions:", JSON.stringify(await r.json()));
  console.log("bad key status:", (await fetch(BASE + "/api/sessions", { headers: { "X-Key": "nope" } })).status);
  ws.close(); process.exit(0);
});
ws.on("error", (e) => { console.error("ws error", e.message); process.exit(1); });
