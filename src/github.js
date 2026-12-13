const { githubToken } = require("./config");

const QUERY = `{
  viewer {
    contributionsCollection {
      contributionCalendar { weeks { contributionDays { contributionLevel } } }
    }
  }
  open: search(query: "is:pr is:open archived:false author:@me", type: ISSUE) { issueCount }
  reviews: search(query: "is:pr is:open archived:false review-requested:@me", type: ISSUE) { issueCount }
}`;
const LEVELS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];

async function fetchGithub() {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${githubToken}`, "Content-Type": "application/json", "User-Agent": "eink-dashboard" },
    body: JSON.stringify({ query: QUERY }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { data, errors } = await res.json();
  if (errors) throw new Error(errors.map((e) => e.message).join("; "));
  const weeks = data.viewer.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays);
  return {
    openPrs: data.open.issueCount,
    reviews: data.reviews.issueCount,
    weeks: weeks.slice(-22).map((w) => w.map((d) => LEVELS.indexOf(d.contributionLevel))), // 0-4, Sunday first
  };
}

module.exports = { fetchGithub };
