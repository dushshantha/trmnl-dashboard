const test = require("node:test");
const assert = require("node:assert");
require("../src/config"); // sets the time zone
const { parseCalendar } = require("../src/calendar");

const PACIFIC = `BEGIN:VTIMEZONE
TZID:America/Los_Angeles
BEGIN:DAYLIGHT
TZOFFSETFROM:-0800
TZOFFSETTO:-0700
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0700
TZOFFSETTO:-0800
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
END:VTIMEZONE`;
const event = (body) => `BEGIN:VEVENT\n${body}\nEND:VEVENT`;
const feed = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", "X-WR-CALNAME:me@example.com", PACIFIC, ...events, "END:VCALENDAR"].join("\n").replace(/\n/g, "\r\n");
const at = (s) => Date.parse(`${s}-08:00`);
const FROM = at("2026-12-12T00:00:00");
const TO = FROM + 8 * 86400_000;
const parse = (...events) => parseCalendar(feed(...events), FROM, TO);
const LA = "TZID=America/Los_Angeles";

test("single event in UTC, and one outside the window", () => {
  const out = parse(event("UID:1\nSUMMARY:Call\nDTSTART:20261212T180000Z\nDTEND:20261212T190000Z"), event("UID:2\nSUMMARY:Old\nDTSTART:20261211T180000Z\nDTEND:20261211T190000Z"));
  assert.deepEqual(out, [{ title: "Call", allDay: false, start: at("2026-12-12T10:00:00"), end: at("2026-12-12T11:00:00") }]);
});

test("weekly event created in summer keeps its wall-clock time in winter", () => {
  const out = parse(event(`UID:1\nSUMMARY:Standup\nDTSTART;${LA}:20260706T093000\nDTEND;${LA}:20260706T094500\nRRULE:FREQ=WEEKLY;BYDAY=MO`));
  assert.deepEqual(out.map((e) => e.start), [at("2026-12-14T09:30:00")]);
});

test("moved, cancelled and deleted occurrences", () => {
  const daily = (uid, extra) => event(`UID:${uid}\nSUMMARY:Daily\nDTSTART;${LA}:20261201T090000\nDTEND;${LA}:20261201T093000\nRRULE:FREQ=DAILY;UNTIL=20261215T170000Z${extra}`);
  const out = parse(
    daily("a", `\nEXDATE;${LA}:20261212T090000`),
    event(`UID:a\nSUMMARY:Daily (moved)\nRECURRENCE-ID;${LA}:20261213T090000\nDTSTART;${LA}:20261213T140000\nDTEND;${LA}:20261213T143000`),
    event(`UID:a\nSUMMARY:Daily\nSTATUS:CANCELLED\nRECURRENCE-ID;${LA}:20261214T090000\nDTSTART;${LA}:20261214T090000\nDTEND;${LA}:20261214T093000`)
  );
  assert.deepEqual(out.map((e) => [e.title, e.start]), [["Daily (moved)", at("2026-12-13T14:00:00")], ["Daily", at("2026-12-15T09:00:00")]]);
});

test("an occurrence moved into the window from beyond it", () => {
  const out = parse(
    event(`UID:a\nSUMMARY:Monthly\nDTSTART;${LA}:20270105T090000\nDTEND;${LA}:20270105T100000\nRRULE:FREQ=MONTHLY`),
    event(`UID:a\nSUMMARY:Monthly\nRECURRENCE-ID;${LA}:20270105T090000\nDTSTART;${LA}:20261216T090000\nDTEND;${LA}:20261216T100000`)
  );
  assert.deepEqual(out.map((e) => e.start), [at("2026-12-16T09:00:00")]);
});

test("all-day events use local days; one already under way is kept", () => {
  const out = parse(event("UID:1\nSUMMARY:Trip\nDTSTART;VALUE=DATE:20261210\nDTEND;VALUE=DATE:20261213"), event("UID:2\nSUMMARY:Past\nDTSTART;VALUE=DATE:20261211\nDTEND;VALUE=DATE:20261212"));
  assert.deepEqual(out, [{ title: "Trip", allDay: true, start: at("2026-12-10T00:00:00"), end: at("2026-12-13T00:00:00") }]);
});

test("hides events the owner declined, not ones someone else did", () => {
  const invite = (uid, who) => event(`UID:${uid}\nSUMMARY:${uid}\nDTSTART:20261212T180000Z\nDTEND:20261212T190000Z\nATTENDEE;PARTSTAT=DECLINED:mailto:${who}@example.com`);
  assert.deepEqual(parse(invite("mine", "me"), invite("theirs", "other")).map((e) => e.title), ["theirs"]);
});
