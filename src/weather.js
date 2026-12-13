// Open-Meteo: free, no key.
const { lat, lon, timezone } = require("./config");

// WMO weather codes -> [label, icon]
function describe(code) {
  if (code === 0) return ["Clear", "clear"];
  if (code === 1) return ["Mostly clear", "clear"];
  if (code === 2) return ["Partly cloudy", "partly"];
  if (code === 3) return ["Cloudy", "cloudy"];
  if (code === 45 || code === 48) return ["Fog", "fog"];
  if (code >= 51 && code <= 57) return ["Drizzle", "rain"];
  if (code >= 61 && code <= 67) return ["Rain", "rain"];
  if (code >= 71 && code <= 77) return ["Snow", "snow"];
  if (code >= 80 && code <= 82) return ["Showers", "rain"];
  if (code === 85 || code === 86) return ["Snow showers", "snow"];
  if (code >= 95) return ["Thunderstorm", "thunder"];
  return ["Unknown", "cloudy"];
}

async function fetchWeather() {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    timezone,
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    forecast_days: 4,
  });
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { current, daily } = await res.json();
  return {
    now: {
      temp: Math.round(current.temperature_2m),
      feels: Math.round(current.apparent_temperature),
      wind: Math.round(current.wind_speed_10m),
      code: current.weather_code,
      isDay: current.is_day === 1,
    },
    days: daily.time.map((date, i) => ({
      date, // YYYY-MM-DD, local
      code: daily.weather_code[i],
      high: Math.round(daily.temperature_2m_max[i]),
      low: Math.round(daily.temperature_2m_min[i]),
      rain: daily.precipitation_probability_max[i],
      sunrise: daily.sunrise[i],
      sunset: daily.sunset[i],
    })),
  };
}

module.exports = { fetchWeather, describe };
