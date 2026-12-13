// The dashboard layout. This is the file to edit to change what's on the panel.
// h() builds the element tree Satori expects: flexbox only, and any box with several children needs display: flex.
const { place, timezone, lowBattery } = require("./config");
const { describe } = require("./weather");
const { icon } = require("./icons");

const W = 800;
const H = 480;
const TOP = 14;
const HEADER = 56;
const FOOTER = 46; // px; excluded from the content hash (see render.js)

const h = (type, style, ...children) => ({ type, props: { style, children: children.length === 1 ? children[0] : children } });
const row = (style, ...c) => h("div", { display: "flex", ...style }, ...c);
const col = (style, ...c) => h("div", { display: "flex", flexDirection: "column", ...style }, ...c);
const img = (src, size) => ({ type: "img", props: { src, width: size, height: size } });

const clock = (ms) => new Date(ms).toLocaleTimeString("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" });
const isoDay = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: timezone });

// Rough LiPo discharge curve; a straight line from 3.3 to 4.2 V reads far too high mid-charge.
const CURVE = [[3.3, 0], [3.6, 10], [3.7, 25], [3.8, 50], [3.9, 68], [4.0, 82], [4.1, 94], [4.2, 100]];
function batteryPct(volts) {
  if (volts <= CURVE[0][0]) return 0;
  for (let i = 1; i < CURVE.length; i++) {
    const [v0, p0] = CURVE[i - 1];
    const [v1, p1] = CURVE[i];
    if (volts <= v1) return Math.round(p0 + ((volts - v0) / (v1 - v0)) * (p1 - p0));
  }
  return 100;
}

const oneLine = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const notice = (title, detail) =>
  col(
    { flex: 1, alignItems: "center", justifyContent: "center" },
    h("div", { fontSize: 28, fontWeight: 700 }, title),
    h("div", { fontSize: 20, marginTop: 6 }, detail)
  );

// ---- Calendar (left) ----

const LEFT = 436;
const RIGHT = W - 2 * 28 - LEFT - 18;
const DAY_H = 35;
const EVENT_H = 35;
const AGENDA_H = 350;

// Today's remaining events, then the following days', for as long as there is room.
function agenda(events, now) {
  const today = isoDay(now);
  const days = new Map([[today, []]]);
  for (const e of events) {
    if (e.end <= now && e.start < now) continue; // over
    const day = isoDay(Math.max(e.start, now)); // something already under way belongs to today
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(e);
  }
  const groups = [];
  let left = AGENDA_H;
  for (const [day, list] of [...days].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const slots = Math.floor((left - DAY_H) / EVENT_H);
    if (slots < 1) break;
    const shown = list.length <= slots ? list : list.slice(0, slots - 1);
    groups.push({ day, shown, hidden: list.length - shown.length });
    left -= DAY_H + EVENT_H * Math.max(1, Math.min(list.length, slots));
  }
  return groups;
}

function dayName(day, now) {
  if (day === isoDay(now)) return "Today";
  const at = (d) => Date.parse(`${d}T12:00Z`);
  if (at(day) - at(isoDay(now)) === 86400_000) return "Tomorrow";
  return new Date(at(day)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });
}

function eventRow(e, now) {
  const isNow = !e.allDay && e.start <= now;
  const title = e.title.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, "").replace(/\s+/g, " ").trim() || "Busy"; // the font has no emoji
  return row(
    { height: EVENT_H, alignItems: "center", fontSize: 22, ...(isNow ? { background: "#000", color: "#fff" } : {}) },
    h("div", { width: 116, boxSizing: "border-box", paddingLeft: isNow ? 8 : 0 }, e.allDay ? "All day" : isNow ? "Now" : clock(e.start)),
    h("div", { width: LEFT - 124, fontWeight: 700, ...oneLine }, title)
  );
}

function calendarPanel(calendar, now) {
  if (calendar === undefined) return notice("Calendar not connected", "Set CALENDAR_ICS_URL in .env");
  if (!calendar) return notice("No calendar data", "Check the server log");
  return col(
    { flex: 1 },
    ...agenda(calendar.data, now).map(({ day, shown, hidden }) =>
      col(
        {},
        h("div", { height: DAY_H, fontSize: 24, fontWeight: 800, paddingTop: 4 }, dayName(day, now)),
        ...shown.map((e) => eventRow(e, now)),
        ...(hidden ? [h("div", { height: EVENT_H, fontSize: 20, paddingTop: 5 }, shown.length ? `+${hidden} more` : `${hidden} events`)] : []),
        ...(shown.length || hidden ? [] : [h("div", { height: EVENT_H, fontSize: 22, paddingTop: 3 }, "Nothing left today")])
      )
    )
  );
}

// ---- Weather (top right) ----

function forecastDay(day) {
  const name = new Date(`${day.date}T12:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
  return col(
    { alignItems: "center", width: 88 },
    h("div", { fontSize: 20, fontWeight: 700 }, name),
    img(icon(describe(day.code)[1]), 38),
    h("div", { fontSize: 20, fontWeight: 700, whiteSpace: "nowrap" }, `${day.high}°/${day.low}°`)
  );
}

function weatherPanel(weather, now) {
  // Match on the date so data from before midnight never labels yesterday as today.
  const today = isoDay(now);
  const current = weather?.data.days.find((d) => d.date === today);
  if (!current) return notice("No weather", "Check the server log");
  const { now: cur, days } = weather.data;
  const [label, iconName] = describe(cur.code);
  return col(
    { flex: 1, justifyContent: "space-evenly" },
    row(
      { alignItems: "center", justifyContent: "space-between" },
      img(icon(iconName, cur.isDay), 76),
      h("div", { fontSize: 76, fontWeight: 800, lineHeight: 1 }, `${cur.temp}°`)
    ),
    col(
      {},
      h("div", { fontSize: 22, fontWeight: 700 }, label),
      h("div", { fontSize: 20, whiteSpace: "nowrap" }, `${current.high}° / ${current.low}° · ${current.rain}% rain`)
    ),
    row({ justifyContent: "space-between" }, ...days.filter((d) => d.date > today).slice(0, 3).map(forecastDay))
  );
}

// ---- GitHub (bottom right) ----

// No greys on this panel, so a busier day is a bigger square rather than a darker one.
const SQUARE = [2, 5, 7, 9, 11];

function githubPanel(github) {
  if (!github) return row({ height: 60 }, notice("No GitHub data", "Check the server log"));
  const { weeks, openPrs, reviews } = github.data;
  return col(
    { height: 112, justifyContent: "space-between" },
    row(
      { justifyContent: "space-between", alignItems: "baseline" },
      h("div", { fontSize: 22, fontWeight: 800 }, "GitHub"),
      h("div", { fontSize: 19, whiteSpace: "nowrap" }, `${openPrs} PR${openPrs === 1 ? "" : "s"} · ${reviews} to review`)
    ),
    row(
      {},
      ...weeks.map((days) =>
        col({}, ...days.map((level) => row({ width: 12, height: 12, alignItems: "center", justifyContent: "center" }, h("div", { width: SQUARE[level], height: SQUARE[level], background: "#000" }, ""))))
      )
    )
  );
}

// ---- Footer and page ----

function battery(volts) {
  const low = volts < lowBattery;
  const pct = batteryPct(volts);
  return row(
    { alignItems: "center", ...(low ? { background: "#000", color: "#fff", padding: "2px 10px" } : {}) },
    h("div", { marginRight: 10, fontWeight: 700, whiteSpace: "nowrap" }, low ? `Charge me: ${pct}%` : `${pct}%`),
    row(
      { width: 44, height: 22, boxSizing: "border-box", border: `3px solid ${low ? "#fff" : "#000"}`, padding: 2 },
      h("div", { width: `${pct}%`, height: "100%", background: low ? "#fff" : "#000" }, "")
    )
  );
}

function footer({ now, device, weather, calendar, github }) {
  const stale = Object.entries({ calendar, weather, GitHub: github })
    .filter(([, source]) => source && now - source.at > 60 * 60 * 1000)
    .map(([name, { at }]) => {
      const day = isoDay(at) === isoDay(now) ? "" : `${new Date(at).toLocaleDateString("en-US", { timeZone: timezone, month: "short", day: "numeric" })}, `;
      return ` · ${name} from ${day}${clock(at)}`;
    });
  const text = `Updated ${clock(now)}${stale.join("")}`;
  const volts = parseFloat(device.battery);
  return row(
    { height: FOOTER, flexShrink: 0, boxSizing: "border-box", alignItems: "center", justifyContent: "space-between", borderTop: "3px solid #000", fontSize: 20 },
    h("div", { width: 500, ...oneLine }, text),
    Number.isFinite(volts) ? battery(volts) : h("div", {}, "")
  );
}

function screen(model) {
  const date = new Date(model.now).toLocaleDateString("en-US", { timeZone: timezone, weekday: "long", month: "long", day: "numeric" });
  return col(
    { width: W, height: H, boxSizing: "border-box", background: "#fff", color: "#000", fontFamily: "Inter, Inter Extended", padding: `${TOP}px 28px 0` },
    row(
      { height: HEADER, boxSizing: "border-box", justifyContent: "space-between", alignItems: "center", borderBottom: "3px solid #000", paddingBottom: 10 },
      h("div", { fontSize: 34, fontWeight: 800 }, date),
      h("div", { fontSize: 26, fontWeight: 500 }, place)
    ),
    row(
      { height: H - TOP - HEADER - FOOTER, overflow: "hidden" },
      col({ width: LEFT, paddingTop: 6 }, calendarPanel(model.calendar, model.now)),
      col(
        { width: RIGHT, marginLeft: 18, boxSizing: "border-box", borderLeft: "3px solid #000", padding: "8px 0 8px 18px" },
        weatherPanel(model.weather, model.now),
        ...(model.github === undefined ? [] : [h("div", { height: 3, background: "#000", margin: "8px 0" }, ""), githubPanel(model.github)])
      )
    ),
    footer(model)
  );
}

module.exports = { screen, W, H, FOOTER };
