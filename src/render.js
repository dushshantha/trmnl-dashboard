// model -> Satori (layout) -> resvg (pixels) -> 1-bit PNG + BMP
const fs = require("node:fs");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const satori = require("satori").default;
const { Resvg } = require("@resvg/resvg-js");
const { screen, W, H, FOOTER } = require("./screen");
const { lowBattery, timezone } = require("./config");

const ROW = W / 8;
const font = (name, subset) =>
  [500, 700, 800].map((weight) => ({ name, weight, data: fs.readFileSync(require.resolve(`@fontsource/inter/files/inter-${subset}-${weight}-normal.woff`)) }));
const fonts = [...font("Inter", "latin"), ...font("Inter Extended", "latin-ext")];

// RGBA -> packed bits, 1 = white, top row first.
function toBits(rgba) {
  const bits = Buffer.alloc(ROW * H);
  for (let i = 0; i < W * H; i++) {
    const luma = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    if (luma >= 128) bits[i >> 3] |= 0x80 >> (i & 7);
  }
  return bits;
}

// The firmware rejects any PNG that isn't exactly 1 bit per pixel, so encode it by hand as 1-bit greyscale.
function toPng(bits) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(W, 0);
  header.writeUInt32BE(H, 4);
  header[8] = 1; // bit depth; the remaining bytes stay 0: greyscale, deflate, no interlace
  const raw = Buffer.alloc((ROW + 1) * H); // each row starts with filter type 0
  for (let y = 0; y < H; y++) bits.copy(raw, y * (ROW + 1) + 1, y * ROW, (y + 1) * ROW);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// 1-bit BMP3. The firmware's first-boot screen requires exactly this layout and size (48,062 bytes).
function toBmp(bits) {
  const offset = 62;
  const buf = Buffer.alloc(offset + bits.length);
  buf.write("BM", 0, "ascii");
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(offset, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(W, 18);
  buf.writeInt32LE(H, 22); // positive = bottom row first
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(1, 28); // bits per pixel
  buf.writeUInt32LE(bits.length, 34);
  buf.writeUInt32LE(2, 46);
  buf.writeUInt32LE(2, 50);
  buf.writeUInt32LE(0x00ffffff, 58); // colour 0 = black (already zero), colour 1 = white
  for (let y = 0; y < H; y++) bits.copy(buf, offset + (H - 1 - y) * ROW, y * ROW, (y + 1) * ROW);
  return buf;
}

async function render(model) {
  const svg = await satori(screen(model), { width: W, height: H, fonts });
  const bits = toBits(new Resvg(svg).render().pixels);

  // The device skips the download and the refresh when the filename hasn't changed. The footer's clock and
  // battery would change it every time, so hash only what's above it, plus the hour (so "Updated" is never
  // more than about an hour behind) and the low-battery state (so that warning shows promptly).
  const hour = new Date(model.now).toLocaleString("sv-SE", { timeZone: timezone }).slice(0, 13);
  const low = parseFloat(model.device.battery) < lowBattery;
  const hash = crypto
    .createHash("sha1")
    .update(bits.subarray(0, (H - FOOTER) * ROW))
    .update(`${hour}|${low}`)
    .digest("hex")
    .slice(0, 12);
  return { hash, png: toPng(bits), bmp: toBmp(bits) };
}

module.exports = { render };
