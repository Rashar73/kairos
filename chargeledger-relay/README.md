# ChargeLedger relay for the Grizzl-E

A tiny server that your Grizzl-E charger reports to over OCPP 1.6 (the standard charger protocol).
It records every charging session and tells ChargeLedger when the car is charging. It runs free on
Cloudflare Workers, and nothing about your charging is stored in this repository.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Rashar73/kairos/tree/main/chargeledger-relay)

## Set up (about 10 minutes, works from a phone)

1. **Deploy.** Tap the button above and sign in to (or create) a free Cloudflare account.
   When it asks for `CHARGER_TOKEN` and `READ_KEY`, enter two different long random passwords
   (letters and numbers only). Keep them somewhere safe. When it finishes, note the address it gives you,
   such as `https://chargeledger-relay.yourname.workers.dev`.
2. **Check it.** Open that address. It should say "ChargeLedger relay is running."
3. **Point the charger at it.** On your home Wi-Fi, open the charger's own page at `http://<charger-ip>/`
   (the IP is in your router's device list). Open **Advanced OCPP Settings** and set:
   - OCPP server URL: `wss://chargeledger-relay.yourname.workers.dev/ocpp/<CHARGER_TOKEN>/`
     (keep the slash at the end: the charger adds its own station ID after it)
   - Leave Station ID and Auth key as they are, save, and let the charger restart.

   If there's no OCPP option, or it's locked, ask Grizzl-E support to enable OCPP for your unit.
4. **Connect ChargeLedger.** In ChargeLedger, tap the settings button (the sliders icon), scroll to
   **Grizzl-E live data**, enter the relay address and your `READ_KEY`, then tap **Save and sync**.
   Do this once on each device you use.

Your next charge will show a live "Charging" bar at the top of ChargeLedger, and the session is
added to your history when it ends.

## Keeping the Grizzl-E Connect app working

Once the charger reports to this relay, the Grizzl-E Connect app stops getting data. To copy every
report on to United Chargers as well, in the Cloudflare dashboard open the worker's **Settings → Variables**,
add `UPSTREAM_URL` = `wss://ocpp.unitedchargers.com/ocpp1.6` and a secret `UPSTREAM_AUTH` = `uc_default_auth`
(the values evcc documents). The relay ignores any command United Chargers sends back, so the app can
show data but can't control the charger. This keeps the worker awake while the charger is online,
which still fits in Cloudflare's free tier for one charger.

## Notes

- `AUTO_START` (on by default): if a plugged-in car waits for the server to authorize it, the relay
  authorizes it after 15 seconds. The car's own charging schedule still decides when power flows.
- Routes: `/ocpp/<CHARGER_TOKEN>/<station>` for the charger, `/api/sessions?since=<id>` and `/api/live`
  for ChargeLedger (send the key in the `X-Key` header). Only the origins in `ALLOWED_ORIGINS` can read.
- Local test: `npm install`, put the two secrets in `.dev.vars`, run `npx wrangler dev`, then `npm test`
  runs a fake charger through a full session.
