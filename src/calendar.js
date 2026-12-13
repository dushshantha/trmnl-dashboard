// Reads a calendar's iCal feed and expands it into plain { title, allDay, start, end } events (times in ms).
const ICAL = require("ical.js").default || require("ical.js");
const { calendarUrl } = require("./config");

const DAYS_AHEAD = 8; // kept in the cache, so the agenda still fills if the feed is down for a while

function parseCalendar(text, from, to) {
  const root = new ICAL.Component(ICAL.parse(text));
  // For a primary Google calendar the feed's name is its owner's address, which tells us whose replies to honour.
  const owner = String(root.getFirstPropertyValue("x-wr-calname") || "").toLowerCase();

  const masters = [];
  const overrides = []; // single occurrences of a repeating event that were moved, edited or cancelled
  const overridden = new Set();
  const occurrenceKey = (uid, time) => `${uid}|${time.toJSDate().getTime()}`;
  for (const component of root.getAllSubcomponents("vevent")) {
    const event = new ICAL.Event(component, { exceptions: [] });
    if (!event.startDate) continue;
    if (event.isRecurrenceException()) {
      overrides.push(event);
      overridden.add(occurrenceKey(event.uid, event.recurrenceId));
    } else masters.push(event);
  }

  const events = [];
  const add = (event, startDate, endDate) => {
    const start = startDate.toJSDate().getTime();
    const end = endDate.toJSDate().getTime();
    if (start >= to || (end <= from && start < from)) return;
    if (event.component.getFirstPropertyValue("status") === "CANCELLED") return;
    const declined = event.attendees.some(
      (a) => a.getParameter("partstat") === "DECLINED" && String(a.getFirstValue()).toLowerCase() === `mailto:${owner}`
    );
    if (declined) return;
    events.push({ title: (event.summary || "Busy").trim(), allDay: startDate.isDate, start, end });
  };

  for (const event of masters) {
    if (!event.isRecurring()) {
      add(event, event.startDate, event.endDate);
      continue;
    }
    const occurrences = event.iterator();
    for (let next; (next = occurrences.next()) && next.toJSDate().getTime() < to; ) {
      if (overridden.has(occurrenceKey(event.uid, next))) continue;
      const { startDate, endDate } = event.getOccurrenceDetails(next);
      add(event, startDate, endDate);
    }
  }
  for (const event of overrides) add(event, event.startDate, event.endDate);

  return events.sort((a, b) => a.start - b.start || b.allDay - a.allDay || a.end - b.end);
}

async function fetchCalendar() {
  const url = new URL(calendarUrl.replace(/^webcal:/, "https:"));
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (!text.trimStart().startsWith("BEGIN:VCALENDAR")) throw new Error("the address did not return an iCal feed");
  const midnight = new Date().setHours(0, 0, 0, 0);
  return parseCalendar(text, midnight, midnight + DAYS_AHEAD * 86400_000);
}

module.exports = { fetchCalendar, parseCalendar };
