# E-ink desk dashboard for TRMNL

A small Node.js server for a [TRMNL](https://usetrmnl.com) 7.5" e-paper device (tested with the Seeed TRMNL 7.5" OG DIY Kit on firmware 1.5.12). It shows your calendar, the weather and your GitHub activity, and updates every 15 minutes.

![Example screen](docs/screenshot.png)

*Sample data.*

The device runs TRMNL's stock firmware and only polls this server. The server fetches the data, lays out the page and renders a 1-bit 800×480 image, so you can change the dashboard without reflashing anything.

## What's on the screen

- **Calendar:** the rest of today, then the next few days, from any iCal feed. An event in progress is highlighted, and events you declined are hidden.
- **Weather:** now, today's high and low, and a 3-day outlook from [Open-Meteo](https://open-meteo.com), which needs no account.
- **GitHub:** your open PRs, reviews waiting on you, and your contribution grid.
- **Footer:** last update time and battery level, with a "Charge me" warning when it runs low.

It is also careful with the battery: it renders ahead of time so the device gets an instant answer, skips redrawing when nothing changed, and sleeps through the night (11 pm to 6 am by default).

## Run it

You need Node.js 22 or newer.

```sh
npm install
cp .env.example .env    # then fill in .env
npm start
```

Open http://localhost:3000/preview to see the current screen. Any source you leave unset is simply left off the screen.

## Point your device at it

In the TRMNL firmware's Wi-Fi setup portal, set the custom server to `http://<this machine's IP>:3000`. The machine must stay on and be reachable from the device's Wi-Fi, so check that your firewall allows port 3000 and reserve the machine's IP in your router.

## Customise

- **Layout:** `src/screen.js`. It uses [Satori](https://github.com/vercel/satori), so it is flexbox in plain JavaScript. Stick to black and white, with lines 2 px or thicker.
- **Data sources:** `src/weather.js`, `src/calendar.js` and `src/github.js`. Each returns plain data, and the last good result is cached in `data/`, so a failing API shows slightly old data instead of a blank screen.
- **Settings:** see `.env.example`.

Run the tests with `npm test`.

## Running it on another machine

`start.sh` runs the server in the background and restarts it if it exits. Run it at boot, for example from a Synology NAS's Task Scheduler. `./deploy.sh` copies code changes to that machine over SSH and restarts it. It expects Node in `~/dashboard/node` and the app in `~/dashboard/app` there, and reads the target from `DEPLOY_HOST` in `.env`.

## Firmware notes

These requirements come from TRMNL firmware 1.5.12 and are already handled. Keep them in mind if you put a proxy in front of the server:

- Image responses must include `Content-Length`. Without it, the device fails the download and retries every few seconds.
- The first-boot image from `/api/setup` must be a 1-bit BMP of exactly 48,062 bytes.
- PNGs must be 800×480 at exactly 1 bit per pixel.
- The device skips the download when `filename` hasn't changed.

`stub.js` (`npm run stub`) is a minimal test server for checking a new device.

## License

[MIT](LICENSE)
