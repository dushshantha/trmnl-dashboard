// Small JSON file holding the last good result per source and the last device report,
// so a failing API or a server restart shows slightly old data instead of a blank panel.
const fs = require("node:fs");
const path = require("node:path");
const { dataDir } = require("./config");

const file = path.join(dataDir, "state.json");
fs.mkdirSync(dataDir, { recursive: true });

let state = { sources: {}, device: {} };
try {
  state = { ...state, ...JSON.parse(fs.readFileSync(file, "utf8")) };
} catch (err) {
  if (err.code !== "ENOENT") console.error(`Ignoring unreadable ${file}: ${err.message}`);
}

function save() {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 }); // holds calendar events
  fs.renameSync(`${file}.tmp`, file);
}

// Returns { data, at } from a fresh fetch, or from the last good one if the fetch fails.
async function lastGood(name, fetcher) {
  try {
    state.sources[name] = { data: await fetcher(), at: Date.now() };
    save();
  } catch (err) {
    console.error(`[${name}] fetch failed, using last good data: ${err.message}`);
  }
  return state.sources[name] || null;
}

function saveDevice(report) {
  state.device = { ...report, at: Date.now() };
  save();
  if (report.battery) {
    fs.appendFileSync(path.join(dataDir, "battery.csv"), `${new Date().toISOString()},${report.battery},${report.rssi ?? ""}\n`);
  }
}

module.exports = { lastGood, saveDevice, device: () => state.device };
