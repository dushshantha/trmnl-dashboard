const fs = require("node:fs");
const path = require("node:path");

const envFile = path.join(__dirname, "..", ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile); // real environment variables win over the file

const timezone = process.env.TIMEZONE || "America/Los_Angeles";
process.env.TZ = timezone; // so all-day and zoneless calendar events land on the right local day

const num = (name, fallback) => {
  const v = Number(process.env[name] || fallback);
  if (!Number.isFinite(v)) throw new Error(`${name} must be a number, got "${process.env[name]}"`);
  return v;
};

module.exports = {
  port: num("PORT", 3000),
  refresh: num("REFRESH", 900), // seconds between device wakes
  renderEvery: num("RENDER_EVERY", 300), // seconds between fetch + render on the server
  nightStart: num("NIGHT_START", 23), // hour the device starts its long sleep
  nightEnd: num("NIGHT_END", 6), // hour it wakes up again
  lowBattery: num("LOW_BATTERY", 3.5), // volts
  imageFormat: process.env.IMAGE_FORMAT === "bmp" ? "bmp" : "png",
  dataDir: process.env.DATA_DIR || path.join(__dirname, "..", "data"),
  timezone,
  calendarUrl: (process.env.CALENDAR_ICS_URL || "").trim(), // secret: never log it
  githubToken: (process.env.GITHUB_TOKEN || "").trim(), // secret: never log it
  place: process.env.PLACE || "San Diego",
  lat: num("LAT", 32.7157),
  lon: num("LON", -117.1611),
};
