const { refresh, nightStart, nightEnd, timezone } = require("./config");

// Seconds the device should sleep: the normal rate by day, one long sleep until morning at night.
function refreshRate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const hour = get("hour");
  const isNight = nightStart > nightEnd ? hour >= nightStart || hour < nightEnd : hour >= nightStart && hour < nightEnd;
  if (!isNight) return refresh;
  const elapsed = hour * 3600 + get("minute") * 60 + get("second");
  const untilMorning = (nightEnd * 3600 - elapsed + 86400) % 86400;
  return untilMorning + 60; // a minute's slack, so clock drift doesn't cause an extra wake just before morning
}

module.exports = { refreshRate };
