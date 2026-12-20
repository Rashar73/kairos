# ChargeLedger relay for the Grizzl-E

A tiny server that collects your Grizzl-E charging sessions and tells ChargeLedger when the car is
charging. It runs free on Cloudflare Workers, and nothing about your charging is stored in this repository.

It can get the data two ways. Use whichever works for your charger:

- **Grizzl-E Connect cloud (recommended, nothing to change on the charger).** The relay signs in to the
  same cloud the Grizzl-E Connect app uses, with your app email and password, and reads the charger once
  a minute. The app keeps working as before. This cloud API isn't documented by United Chargers, so a
  future app update could break it.
- **OCPP.** The charger reports straight to the relay. This needs the charger's Advanced OCPP Settings,
  which United Chargers locks on many units.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Rashar73/kairos/tree/main/chargeledger-relay)

## Set up with the Grizzl-E Connect cloud (about 5 minutes, works from a phone)

1. **Deploy.** Tap the button above and sign in to (or create) a free Cloudflare account. When it asks:
   - `READ_KEY`: make up a long random password (letters and numbers only).
   - `GRIZZLE_EMAIL` and `GRIZZLE_PASSWORD`: the email and password you use in the Grizzl-E Connect app.
     If you sign in to the app with Google or Apple, first create an email account in the app and share
     the charger with it, then use that one.
   - `CHARGER_TOKEN`: leave blank.

   Note the address it gives you, such as `https://chargeledger-relay.yourname.workers.dev`.
2. **Connect ChargeLedger.** Tap the settings button (the sliders icon), scroll to **Grizzl-E live data**,
   enter the relay address and your `READ_KEY`, then tap **Save and sync**. Within a minute the bar at the
   top shows the charger's status.

**Already deployed?** In the Cloudflare dashboard open **Workers & Pages → chargeledger-relay → Settings →
Variables and Secrets**, add `GRIZZLE_EMAIL` and `GRIZZLE_PASSWORD` as secrets, and make sure the worker is
running the latest code from this folder (it includes a once-a-minute schedule).

Sessions are measured from the minute energy starts flowing to the last minute it flows, so a car that
plugs in at 6 PM and waits for off-peak is costed from when it actually charged. Because the cloud is read
once a minute, start and end times can be off by up to a minute.

## Set up with OCPP

1. Deploy as above, and give `CHARGER_TOKEN` a second long random password.
2. On your home Wi-Fi, open the charger's own page at `http://<charger-ip>/`, open **Advanced OCPP Settings**
   and set the OCPP server URL to `wss://chargeledger-relay.yourname.workers.dev/ocpp/<CHARGER_TOKEN>/`
   (keep the slash at the end: the charger adds its own station ID after it). Leave Station ID and Auth key
   as they are. If the settings are locked, ask Grizzl-E support to enable OCPP for your unit.
3. Connect ChargeLedger as above.

Once the charger reports over OCPP, the Grizzl-E Connect app stops getting data. To copy every report on to
United Chargers as well, add the variable `UPSTREAM_URL` = `wss://ocpp.unitedchargers.com/ocpp1.6` and the
secret `UPSTREAM_AUTH` = `uc_default_auth`. The relay ignores commands United Chargers sends back.

## Notes

- Routes: `/ocpp/<CHARGER_TOKEN>/<station>` for the charger, `/api/sessions?since=<id>`, `/api/live` and
  `/api/poll` (reads the cloud right away) for ChargeLedger, with the key in the `X-Key` header. Only the
  origins in `ALLOWED_ORIGINS` can read from a browser.
- `GRIZZLE_STATION` (optional): the charger's serial if your account has more than one.
- `AUTO_START` (OCPP only, on by default): authorizes a plugged-in car that waits for the server.
- Local tests: `npm install`, then
  - OCPP: put `CHARGER_TOKEN=testtoken` and `READ_KEY=testkey` in `.dev.vars`, run `npx wrangler dev`, then `npm test`.
  - Cloud: run `node test/fake-cloud.mjs serve`, put `READ_KEY=testkey`, `GRIZZLE_EMAIL=me@example.com`,
    `GRIZZLE_PASSWORD=pw` and `GRIZZLE_API=http://127.0.0.1:8788` in `.dev.vars`, run `npx wrangler dev`,
    then `node test/fake-cloud.mjs run`.
