// TRMNL BYOS stub server: renders a test screen and serves it to the device.
// Run: npm install && npm start   (Node 18+)
// Then set the device's Custom Server to http://<this-laptop-ip>:3000

const http = require("node:http");
const os = require("node:os");
const crypto = require("node:crypto");
const sharp = require("sharp");

const PORT = Number(process.env.PORT || 3000);
const REFRESH = Number(process.env.REFRESH || 120); // seconds between device wakes (use 900+ once it works)
const W = 800;
const H = 480;

const screens = new Map(); // filename -> { bmp, png }
let latest = null;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function batteryPct(volts) {
  const v = parseFloat(volts);
  if (!Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, Math.round(((v - 3.3) / (4.2 - 3.3)) * 100)));
}

function screenSvg(device) {
  const now = new Date();
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const date = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const pct = batteryPct(device.battery);
  const battery = device.battery ? `${device.battery} V${pct === null ? "" : ` (${pct}%)`}` : "n/a";
  const footer = `battery ${battery} · wifi ${device.rssi ?? "n/a"} dBm · fw ${device.fw ?? "n/a"} · next wake ${REFRESH}s`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#fff"/>
  <rect x="12" y="12" width="${W - 24}" height="${H - 24}" fill="none" stroke="#000" stroke-width="4" rx="16"/>
  <text x="48" y="92" font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="700" fill="#000">It works. This came from your server.</text>
  <text x="48" y="250" font-family="Helvetica, Arial, sans-serif" font-size="150" font-weight="700" fill="#000">${esc(time)}</text>
  <text x="52" y="310" font-family="Helvetica, Arial, sans-serif" font-size="36" fill="#000">${esc(date)}</text>
  <line x1="48" y1="382" x2="${W - 48}" y2="382" stroke="#000" stroke-width="3"/>
  <text x="48" y="428" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="#000">${esc(footer)}</text>
</svg>`;
}

// 1-bit BMP3, laid out exactly like `magick ... -monochrome -depth 1 bmp3:` (48,062 bytes).
function toBmp3(gray) {
  const rowBytes = W / 8; // 100, already a multiple of 4
  const pixelBytes = rowBytes * H;
  const offset = 14 + 40 + 8;
  const buf = Buffer.alloc(offset + pixelBytes);
  buf.write("BM", 0, "ascii");
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(offset, 10);
  buf.writeUInt32LE(40, 14); // BITMAPINFOHEADER
  buf.writeInt32LE(W, 18);
  buf.writeInt32LE(H, 22); // positive = bottom-up rows
  buf.writeUInt16LE(1, 26); // planes
  buf.writeUInt16LE(1, 28); // bits per pixel
  buf.writeUInt32LE(0, 30); // no compression
  buf.writeUInt32LE(pixelBytes, 34);
  buf.writeUInt32LE(2, 46); // colours used
  buf.writeUInt32LE(2, 50); // important colours
  buf.writeUInt32LE(0x00000000, 54); // index 0 = black
  buf.writeUInt32LE(0x00ffffff, 58); // index 1 = white
  for (let y = 0; y < H; y++) {
    const rowStart = offset + (H - 1 - y) * rowBytes;
    for (let x = 0; x < W; x++) {
      if (gray[y * W + x] >= 128) buf[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return buf;
}

async function render(device) {
  const svg = Buffer.from(screenSvg(device));
  const gray = await sharp(svg).flatten({ background: "#fff" }).greyscale().raw().toBuffer();
  const bmp = toBmp3(gray);
  const png = await sharp(gray, { raw: { width: W, height: H, channels: 1 } }).threshold(128).png().toBuffer();
  const filename = crypto.createHash("sha1").update(bmp).digest("hex").slice(0, 12);
  screens.set(filename, { bmp, png });
  if (screens.size > 20) screens.delete(screens.keys().next().value);
  latest = filename;
  return filename;
}

function sendJson(res, status, body) {
  const payload = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": payload.length });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname.replace(/\/+$/, "") || "/"; // firmware calls /api/setup/ with a trailing slash
  const base = `http://${req.headers.host}`;
  const h = req.headers;
  const stamp = new Date().toLocaleTimeString();

  try {
    if (path === "/api/setup") {
      const mac = h["id"] || "unknown";
      const apiKey = crypto.createHash("sha1").update(`stub:${mac}`).digest("base64url").slice(0, 22);
      const friendlyId = apiKey.slice(0, 6).toUpperCase();
      const filename = await render({});
      console.log(`[${stamp}] setup  mac=${mac} -> api_key=${apiKey}`);
      return sendJson(res, 200, {
        status: 200,
        api_key: apiKey,
        friendly_id: friendlyId,
        image_url: `${base}/screens/${filename}.bmp`,
        filename,
      });
    }

    if (path === "/api/display") {
      const device = { battery: h["battery-voltage"], rssi: h["rssi"], fw: h["fw-version"] };
      const filename = await render(device);
      console.log(
        `[${stamp}] display mac=${h["id"]} battery=${device.battery}V rssi=${device.rssi} fw=${device.fw} -> ${filename}`
      );
      return sendJson(res, 200, {
        status: 0,
        image_url: `${base}/screens/${filename}.bmp`,
        filename,
        refresh_rate: REFRESH,
        reset_firmware: false,
        update_firmware: false,
        firmware_url: null,
        special_function: "none",
      });
    }

    if (path === "/api/log" && req.method === "POST") {
      console.log(`[${stamp}] device log: ${await readBody(req)}`);
      return sendJson(res, 200, { status: 200 });
    }

    const m = path.match(/^\/screens\/([a-f0-9]+)\.(bmp|png)$/);
    if (m && screens.has(m[1])) {
      const s = screens.get(m[1]);
      const body = m[2] === "bmp" ? s.bmp : s.png;
      // Content-Length is required: without it Node sends chunked, and the firmware can't size its download buffer.
      res.writeHead(200, { "Content-Type": m[2] === "bmp" ? "image/bmp" : "image/png", "Content-Length": body.length });
      return res.end(body);
    }

    if (path === "/" || path === "/preview") {
      if (!latest) await render({});
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(
        `<body style="margin:24px;font-family:sans-serif"><p>Latest screen (what the panel shows):</p>` +
          `<img src="/screens/${latest}.png" style="border:1px solid #ccc;max-width:100%"></body>`
      );
    }

    console.log(`[${stamp}] 404 ${req.method} ${req.url}`);
    res.writeHead(404).end("not found");
  } catch (err) {
    console.error(err);
    res.writeHead(500).end("error");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  console.log(`TRMNL stub listening on port ${PORT}`);
  console.log(`Set the device's Custom Server to one of:`);
  for (const ip of ips) console.log(`  http://${ip}:${PORT}`);
  console.log(`Preview in a browser: http://localhost:${PORT}/preview`);
});
