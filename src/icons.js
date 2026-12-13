// Heavy black line icons on a 64x64 grid, drawn for a 1-bit panel (no greys, no thin strokes).
const line = (d) => `<path d="${d}" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;

function sun(cx, cy, r) {
  let rays = "";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const p = (d) => `${(cx + Math.cos(a) * d).toFixed(1)} ${(cy + Math.sin(a) * d).toFixed(1)}`;
    rays += `M${p(r + 6)}L${p(r + 12)}`;
  }
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="#000" stroke-width="4"/>${line(rays)}`;
}
const moon = (dx = 0, dy = 0, s = 1) =>
  `<g transform="translate(${dx} ${dy}) scale(${s})"><path d="M40 10A23 23 0 1 0 54 40A19 19 0 0 1 40 10Z" fill="#000"/></g>`;
const cloud = (y = 0) =>
  `<path transform="translate(0 ${y})" d="M18 50a11 11 0 0 1-1-22a16 16 0 0 1 31-3a12.500 12.500 0 0 1-1 25Z" fill="#fff" stroke="#000" stroke-width="4" stroke-linejoin="round"/>`;

const shapes = {
  clear: (day) => (day ? sun(32, 32, 13) : moon()),
  partly: (day) => (day ? sun(42, 21, 9) : moon(24, -2, 0.62)) + cloud(6),
  cloudy: () => cloud(-3),
  fog: () => cloud(-10) + line("M10 50H54M18 59H46"),
  rain: () => cloud(-10) + line("M20 48l-4 10M33 48l-4 10M46 48l-4 10"),
  snow: () => cloud(-10) + [18, 32, 46].map((x) => `<circle cx="${x}" cy="${x === 32 ? 58 : 51}" r="3.500" fill="#000"/>`).join(""),
  thunder: () => cloud(-10) + `<path d="M34 36L22 52H31L27 63L42 46H33Z" fill="#000" stroke="#fff" stroke-width="2"/>`,
};

function icon(name, isDay = true) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="256" height="256">${shapes[name](isDay)}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

module.exports = { icon };
