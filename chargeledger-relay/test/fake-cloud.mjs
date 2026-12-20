// Pretends to be the Grizzl-E Connect cloud and walks the relay through one scheduled charge.
// Usage: start `node test/fake-cloud.mjs serve` (port 8788), run wrangler dev with
// GRIZZLE_API=http://127.0.0.1:8788, then `node test/fake-cloud.mjs run`.
import http from "http";
const MODE = process.argv[2];
if (MODE === "serve") {
  let state = { step: 0, logins: 0, token: "t1" };
  const startAt = new Date(Date.now() - 2 * 3600e3).toISOString();
  const charge = (wh, kw) => ({ startAt, energy: wh, power: kw, meterValues: { currentImport: [kw ? 31.5 : 0], voltage: [241] } });
  const steps = [
    { status: "Available", charge: null },
    { status: "SuspendedEV", charge: charge(0, 0) },     // plugged in, car waits for off-peak
    { status: "Charging", charge: charge(800, 7.6) },
    { status: "Charging", charge: charge(2000, 7.6) },
    { status: "SuspendedEV", charge: charge(2500, 0) },  // car full
    { status: "Available", charge: null },               // unplugged
  ];
  http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (req.url === "/client/auth/login") {
        const b = JSON.parse(body);
        if (b.emailOrPhone !== "me@example.com" || b.password !== "pw") return send(401, { message: "bad" });
        state.logins++; state.token = "t" + state.logins; return send(200, { token: state.token, refreshToken: "r" + state.logins });
      }
      if (req.url === "/client/auth/refresh-token") { state.token = "tr" + Date.now(); return send(200, { token: state.token }); }
      if (req.url.startsWith("/client/stations")) {
        if (req.headers.authorization !== "Bearer " + state.token) return send(401, { message: "expired" });
        if (req.url.includes("expire")) {}
        const s = steps[Math.min(state.step, steps.length - 1)];
        if (state.step === 3) state.token = "expired-now"; // force a refresh on the next call
        state.step++;
        return send(200, [{ _id: "abc", identity: "GRS-TEST", online: true, model: { displayName: "Grizzl-E Smart" }, connectors: [{ status: s.status, errorCode: "NoError", charge: s.charge }] }]);
      }
      send(404, {});
    });
  }).listen(8788, () => console.log("fake cloud on 8788"));
} else {
  const BASE = "http://127.0.0.1:8787", H = { headers: { "X-Key": "testkey" } };
  for (let i = 0; i < 6; i++) {
    const r = await (await fetch(BASE + "/api/poll", H)).json();
    console.log("poll", i, r.ok ? `${r.live.status} ${r.live.watts}W kWh=${r.live.sessionKwh ?? "-"}` : r.error);
    await new Promise((x) => setTimeout(x, 1100));
  }
  console.log(JSON.stringify((await (await fetch(BASE + "/api/sessions", H)).json()).sessions));
}
