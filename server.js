// E-ink dashboard server for a TRMNL device (firmware 1.5.12, 800x480, 1-bit).
// Run: npm start. Set the device's Custom Server to http://<this-machine-ip>:3000
// Renders ahead of time on a timer, so the device gets an instant answer and can go back to sleep.

const http = require("node:http");
const os = require("node:os");
const crypto = require("node:crypto");
const config = require("./src/config");
const store = require("./src/store");
const { fetchWeather } = require("./src/weather");
const { fetchCalendar } = require("./src/calendar");
const { fetchGithub } = require("./src/github");
const { render } = require("./src/render");
const { refreshRate } = require("./src/schedule");

const screens = new Map(); // hash -> { png, bmp }; the last few, in case the device is mid-download
let current = null;

// A source is undefined when it isn't set up, and null when it is but has never loaded.
async function update() {
  const [weather, calendar, github] = await Promise.all([
    store.lastGood("weather", fetchWeather),
    config.calendarUrl ? store.lastGood("calendar", fetchCalendar) : undefined,
    config.githubToken ? store.lastGood("github", fetchGithub) : undefined,
  ]);
  const next = await render({ now: Date.now(), weather, calendar, github, device: store.device() });
  if (next.hash === current?.hash) return; // the device would skip it anyway
  screens.set(next.hash, next);
  if (screens.size > 10) screens.delete(screens.keys().next().value);
  current = next;
  log(`new screen ${next.hash} (${next.png.length} byte png)`);
}

const log = (msg) => console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);

// Always send Content-Length: without it Node sends chunked, and the firmware can't size its download buffer.
function send(res, status, type, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, { "Content-Type": type, "Content-Length": buf.length });
  res.end(buf);
}
const sendJson = (res, body) => send(res, 200, "application/json", JSON.stringify(body));

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw new Error("request body too large");
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString();
}

async function handle(req, res) {
  const path = req.url.split("?")[0].replace(/\/+$/, "") || "/"; // firmware calls /api/setup/ with a trailing slash
  const base = `http://${req.headers.host}`;
  const h = req.headers;

  if (path === "/api/setup") {
    const mac = h["id"] || "unknown";
    const apiKey = crypto.createHash("sha1").update(`stub:${mac}`).digest("base64url").slice(0, 22);
    log(`setup   mac=${mac}`);
    return sendJson(res, {
      status: 200,
      api_key: apiKey,
      friendly_id: apiKey.slice(0, 6).toUpperCase(),
      image_url: `${base}/screens/${current.hash}.bmp`, // first boot only accepts the 48,062-byte BMP
      filename: current.hash,
    });
  }

  if (path === "/api/display") {
    const rate = refreshRate();
    sendJson(res, {
      status: 0,
      image_url: `${base}/screens/${current.hash}.${config.imageFormat}`,
      filename: current.hash,
      refresh_rate: rate,
      reset_firmware: false,
      update_firmware: false,
      firmware_url: null,
      special_function: "none",
    });
    log(`display battery=${h["battery-voltage"]}V rssi=${h["rssi"]} fw=${h["fw-version"]} -> ${current.hash}, sleep ${rate}s`);
    if (h["battery-voltage"]) {
      store.saveDevice({ battery: h["battery-voltage"], rssi: h["rssi"], fw: h["fw-version"] });
      if (parseFloat(h["battery-voltage"]) < config.lowBattery) log("LOW BATTERY: charge the device");
    }
    return;
  }

  if (path === "/api/log" && req.method === "POST") {
    log(`device log: ${await readBody(req)}`);
    return sendJson(res, { status: 200 });
  }

  const m = path.match(/^\/screens\/([a-f0-9]+)\.(bmp|png)$/);
  if (m && screens.has(m[1])) {
    log(`image   ${m[1]}.${m[2]}`);
    return send(res, 200, `image/${m[2]}`, screens.get(m[1])[m[2]]);
  }

  if (path === "/" || path === "/preview") {
    return send(
      res,
      200,
      "text/html",
      `<!doctype html><meta http-equiv="refresh" content="30"><title>Dashboard preview</title>` +
        `<body style="margin:24px;font-family:sans-serif;background:#ddd"><p>Latest screen. The device picks it up on its next wake.</p>` +
        `<img src="/screens/${current.hash}.png" style="max-width:100%">`
    );
  }

  log(`404 ${req.method} ${req.url}`);
  send(res, 404, "text/plain", "not found");
}

const server = http.createServer((req, res) =>
  handle(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) send(res, 500, "text/plain", "error");
  })
);

async function main() {
  await update(); // have a screen ready before the device can ask for one
  setInterval(() => update().catch((err) => console.error("render failed, keeping the previous screen:", err)), config.renderEvery * 1000);
  server.listen(config.port, "0.0.0.0", () => {
    log(`listening on port ${config.port}`);
    for (const i of Object.values(os.networkInterfaces()).flat()) {
      if (i.family === "IPv4" && !i.internal) console.log(`  device server: http://${i.address}:${config.port}`);
    }
    console.log(`  preview:       http://localhost:${config.port}/preview`);
  });
}

main();
