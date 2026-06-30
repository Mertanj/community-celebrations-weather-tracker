const state = {
  unit: localStorage.getItem("weather-unit") || "c",
  dashboard: null,
  groupedRows: [],
  filteredRows: [],
  dataMode: "api",
  currentView: "table",
  map: null,
  mapMarkers: null,
};

const summaryGrid = document.getElementById("summary-grid");
const changesList = document.getElementById("changes-list");
const eventsBody = document.getElementById("events-body");
const lastUpdated = document.getElementById("last-updated");
const refreshButton = document.getElementById("refresh-button");
const dateFilter = document.getElementById("date-filter");
const regionFilter = document.getElementById("region-filter");
const riskFilter = document.getElementById("risk-filter");
const searchFilter = document.getElementById("search-filter");
const drawer = document.getElementById("detail-drawer");
const drawerBackdrop = document.getElementById("drawer-backdrop");
const drawerClose = document.getElementById("drawer-close");
const drawerContent = document.getElementById("drawer-content");
const tableViewButton = document.getElementById("table-view-button");
const mapViewButton = document.getElementById("map-view-button");
const tablePanel = document.getElementById("table-panel");
const mapPanel = document.getElementById("map-panel");
const mapCanvas = document.getElementById("map");
const mapEmpty = document.getElementById("map-empty");

const ACTION_TEXT = {
  red: "Take Action",
  orange: "Be Prepared",
  yellow: "Be Aware",
  green: "Clear",
};

const RISK_WEIGHT = { green: 0, yellow: 1, orange: 2, red: 3 };

const WEATHER_CODES = {
  0: ["Clear", "☀️"],
  1: ["Mostly clear", "🌤️"],
  2: ["Partly cloudy", "⛅"],
  3: ["Cloudy", "☁️"],
  45: ["Fog", "🌫️"],
  48: ["Fog", "🌫️"],
  51: ["Light drizzle", "🌦️"],
  53: ["Drizzle", "🌦️"],
  55: ["Heavy drizzle", "🌧️"],
  61: ["Light rain", "🌦️"],
  63: ["Rain", "🌧️"],
  65: ["Heavy rain", "🌧️"],
  80: ["Rain showers", "🌦️"],
  81: ["Showers", "🌧️"],
  82: ["Heavy showers", "⛈️"],
  95: ["Thunderstorm", "⛈️"],
  96: ["Thunderstorm + hail", "⛈️"],
  99: ["Severe thunderstorm", "⛈️"],
};

const COUNTRY_WARNING_URLS = {
  Australia: "https://www.bom.gov.au/australia/warnings/",
  Belgium: "https://www.meteo.be/en/weather/warnings",
  Brazil: "https://alertas2.inmet.gov.br/",
  Canada: "https://weather.gc.ca/warnings/index_e.html",
  Chile: "https://www.meteochile.gob.cl/",
  France: "https://vigilance.meteofrance.fr/en",
  Germany: "https://www.dwd.de/EN/weather/warnings_germany/warnings_germany.html",
  India: "https://mausam.imd.gov.in/",
  Indonesia: "https://www.bmkg.go.id/cuaca/peringatan-dini-cuaca.bmkg",
  Japan: "https://www.jma.go.jp/bosai/warning/",
  Malaysia: "https://www.met.gov.my/en/forecast/warning/",
  Mexico: "https://smn.conagua.gob.mx/en/",
  Peru: "https://www.senamhi.gob.pe/?p=aviso-meteorologico-vigente",
  Poland: "https://meteo.imgw.pl/",
  "South Korea": "https://www.weather.go.kr/eng/w/index.do",
  Spain: "https://www.aemet.es/en/eltiempo/prediccion/avisos",
  Taiwan: "https://www.cwa.gov.tw/V8/E/W/Warning/Warning.html",
  Thailand: "https://www.tmd.go.th/en/warning-and-events/warning-storm",
  "United Kingdom": "https://www.metoffice.gov.uk/weather/warnings-and-advice/uk-warnings",
  "United States": "https://www.weather.gov/",
};

const WIKIPEDIA_TITLES = {
  Antwerp: "Antwerp",
  Atlanta: "Atlanta",
  Bangkok: "Bangkok",
  Barcelona: "Barcelona",
  Bengaluru: "Bangalore",
  Bordeaux: "Bordeaux",
  "Dallas-Fort Worth": "Dallas%E2%80%93Fort_Worth_metroplex",
  Edinburgh: "Edinburgh",
  Hamburg: "Hamburg",
  Jakarta: "Jakarta",
  "Kuala Lumpur": "Kuala_Lumpur",
  Lima: "Lima",
  Melbourne: "Melbourne",
  Mumbai: "Mumbai",
  "New Delhi": "Delhi",
  "New York City": "New_York_City",
  Puebla: "Puebla_(city)",
  "San Francisco": "San_Francisco",
  Santiago: "Santiago",
  "São Paulo": "São_Paulo",
  Seoul: "Seoul",
  "Sendai Miyagi": "Sendai",
  Taipei: "Taipei",
  Tokyo: "Tokyo",
  Vancouver: "Vancouver",
  Warsaw: "Warsaw",
};

const OPEN_METEO_SOURCES = [
  ["best_match", "Open-Meteo Best Match", "https://api.open-meteo.com/v1/forecast"],
  ["ecmwf", "ECMWF (European Centre)", "https://api.open-meteo.com/v1/ecmwf"],
  ["gfs", "GFS (US Global Forecast System)", "https://api.open-meteo.com/v1/gfs"],
];

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function unique(values) {
  return [...new Set(values)];
}

function toFahrenheit(value) {
  if (value === null || value === undefined) return "—";
  return `${Math.round((value * 9) / 5 + 32)}°F`;
}

function toCelsius(value) {
  if (value === null || value === undefined) return "—";
  return `${Math.round(value)}°C`;
}

function formatTemp(value) {
  return state.unit === "f" ? toFahrenheit(value) : toCelsius(value);
}

function compactCondition(label) {
  if (!label) return "Unknown";
  return label.replace("Thunderstorm", "Storm").replace("Partly cloudy", "Partly");
}

function riskWeight(level) {
  return RISK_WEIGHT[level] ?? 0;
}

function actionBadge(level) {
  return `<span class="action-text">${ACTION_TEXT[level] || ""}</span>`;
}

function weatherLabel(code) {
  return WEATHER_CODES[code]?.[0] || "Unknown";
}

function weatherIcon(code) {
  return WEATHER_CODES[code]?.[1] || "🌤️";
}

function scoreHeat(temp, feelsLike) {
  const t = temp ?? 0;
  const f = feelsLike ?? t;
  if (t >= 39 || f >= 42) return "red";
  if (t >= 35 || f >= 38) return "orange";
  if (t >= 31 || f >= 34) return "yellow";
  return "green";
}

function scoreRainStorm(precip, gust, codes) {
  const p = precip ?? 0;
  const g = gust ?? 0;
  const thunder = codes.some((code) => [95, 96, 99].includes(code));
  const heavyRain = codes.some((code) => [65, 82].includes(code));
  if (thunder && (p >= 70 || g >= 45)) return "red";
  if (thunder || g >= 40 || p >= 70 || heavyRain) return "orange";
  if (p >= 45 || g >= 28 || codes.some((code) => [61, 63, 80, 81].includes(code))) return "yellow";
  return "green";
}

function maxRisk(levels) {
  return levels.reduce((best, level) => (riskWeight(level) > riskWeight(best) ? level : best), "green");
}

function riskPill(level, extraClass = "risk-pill", labelText = null) {
  const label = labelText || (level ? `${level[0].toUpperCase()}${level.slice(1)}` : "None");
  const css = level ? `${extraClass} risk-${level}` : `${extraClass} warning-neutral`;
  return `<span class="${css}">${label}</span>`;
}

function warningPill(warning) {
  if (!warning || !warning.level) {
    return '<span class="warning-pill warning-neutral">No active warning</span>';
  }
  return `<span class="warning-pill warning-${warning.level}">${warning.title || "Official warning"}</span>`;
}

function renderSummaryCard(title, value, description, riskClass = "") {
  const card = document.createElement("div");
  card.className = "summary-card";
  card.innerHTML = `<span class="chip-label">${title}</span><strong class="${riskClass}">${value}</strong><p>${description}</p>`;
  return card;
}

function renderSummary() {
  const summary = state.dashboard.summary;
  summaryGrid.innerHTML = "";
  summaryGrid.append(
    renderSummaryCard("Red", summary.counts.red, "Take Action", "risk-red"),
    renderSummaryCard("Orange", summary.counts.orange, "Be Prepared", "risk-orange"),
    renderSummaryCard("Yellow", summary.counts.yellow, "Be Aware", "risk-yellow"),
    renderSummaryCard("Green", summary.counts.green, "Clear", "risk-green"),
    renderSummaryCard("Official Warnings", summary.official_warning_count, "Active authority warnings or advisories")
  );
}

function renderChanges() {
  const items = state.dashboard.summary.biggest_changes || [];
  changesList.innerHTML = "";
  if (!items.length) {
    changesList.innerHTML = '<div class="empty-state">No major changes since the previous refresh.</div>';
    return;
  }
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "change-item";
    row.innerHTML = `<strong>${item.city_label}:</strong><span>${item.delta}</span>`;
    changesList.append(row);
  }
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const values = line.split(",");
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? "";
    });
    return row;
  });
}

function parseLocalIso(dateStr, timeStr, timezone) {
  const iso = `${dateStr}T${timeStr}:00`;
  const date = new Date(iso);
  return { date, timezone };
}

function getLocalDateParts(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  return {
    label: d.toLocaleDateString([], { month: "short", day: "numeric" }),
    long: d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }),
  };
}

function groupBy(items, keyFn) {
  const map = new Map();
  items.forEach((item) => {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  });
  return map;
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed for ${url}`);
  return response.json();
}

async function loadStaticEvents() {
  const response = await fetch("/static/events.csv");
  const text = await response.text();
  return parseCsv(text).map((row) => ({
    event_id: slugify(`${row.event_name}-${row.event_date}-${row.city_label}`),
    event_name: row.event_name,
    city_label: row.city_label,
    country: row.country,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    event_date: row.event_date,
    timezone: row.timezone,
    start_local: row.start_local,
    end_local: row.end_local,
    region: row.region,
    official_warning_url: row.official_warning_url || COUNTRY_WARNING_URLS[row.country] || "",
    manual_note: row.manual_note || "",
  }));
}

function summarizeDaily(daily, event) {
  return daily.time.map((dayDate, idx) => {
    const code = Number(daily.weather_code[idx]);
    const high = daily.temperature_2m_max[idx];
    const low = daily.temperature_2m_min[idx];
    const apparent = daily.apparent_temperature_max[idx];
    const precip = daily.precipitation_probability_max[idx];
    const wind = daily.wind_gusts_10m_max[idx];
    return {
      date: dayDate,
      label: getLocalDateParts(dayDate).label,
      high_c: high,
      low_c: low,
      max_precip_probability: precip,
      max_wind_gust_kph: wind,
      condition: weatherLabel(code),
      condition_icon: weatherIcon(code),
      risk: maxRisk([scoreHeat(high, apparent), scoreRainStorm(precip, wind, [code])]),
      is_event_day: dayDate === event.event_date,
      is_day_before_event: false,
    };
  });
}

function summarizeEventWindow(hourly, event) {
  const eventHours = [];
  const monitorHours = [];
  hourly.time.forEach((time, idx) => {
    const localHour = Number(time.slice(11, 13));
    if (localHour >= 8 && localHour <= 20 && time.startsWith(event.event_date)) {
      monitorHours.push({
        time_local: time.slice(11, 16),
        temperature_c: hourly.temperature_2m[idx],
        feels_like_c: hourly.apparent_temperature[idx],
        precip_probability: hourly.precipitation_probability[idx],
        wind_gust_kph: hourly.wind_gusts_10m[idx],
        condition: weatherLabel(Number(hourly.weather_code[idx])),
        condition_icon: weatherIcon(Number(hourly.weather_code[idx])),
      });
    }
    if (localHour >= 10 && localHour <= 19 && time.startsWith(event.event_date)) {
      eventHours.push(idx);
    }
  });

  if (!eventHours.length) {
    return {
      start_local: `${event.event_date}T${event.start_local}:00`,
      end_local: `${event.event_date}T${event.end_local}:00`,
      max_temp_c: null,
      max_feels_like_c: null,
      max_precip_probability: null,
      max_wind_gust_kph: null,
      primary_condition: "Unavailable",
      primary_condition_icon: "❔",
      weather_codes: [],
      hourly_points: monitorHours,
    };
  }

  const codes = eventHours.map((idx) => Number(hourly.weather_code[idx]));
  const modeCode = codes.sort((a, b) => codes.filter((v) => v === a).length - codes.filter((v) => v === b).length).pop();
  return {
    start_local: `${event.event_date}T${event.start_local}:00`,
    end_local: `${event.event_date}T${event.end_local}:00`,
    max_temp_c: Math.max(...eventHours.map((idx) => hourly.temperature_2m[idx])),
    max_feels_like_c: Math.max(...eventHours.map((idx) => hourly.apparent_temperature[idx])),
    max_precip_probability: Math.max(...eventHours.map((idx) => hourly.precipitation_probability[idx])),
    max_wind_gust_kph: Math.max(...eventHours.map((idx) => hourly.wind_gusts_10m[idx])),
    primary_condition: weatherLabel(modeCode),
    primary_condition_icon: weatherIcon(modeCode),
    weather_codes: codes,
    hourly_points: monitorHours,
  };
}

function describeDelta(previous, consensus, heat, rain, warningLevel) {
  if (!previous) return "Initial forecast snapshot";
  const changes = [];
  if (previous.consensus_risk !== consensus) {
    changes.push(`Risk ${riskWeight(consensus) > riskWeight(previous.consensus_risk) ? "up" : "down"} to ${consensus[0].toUpperCase()}${consensus.slice(1)}`);
  }
  if ((previous.official_warning_level || null) !== (warningLevel || null)) {
    changes.push(warningLevel ? "Official warning added" : "Official warning cleared");
  }
  if (previous.heat_risk !== heat) changes.push("Heat changed");
  if (previous.rain_storm_risk !== rain) changes.push("Rain/storm changed");
  return changes.length ? changes.join(" • ") : "No major change";
}

function describeConsensus(consensus, heat, rain, warningLevel) {
  const reasons = [`heat risk is ${heat[0].toUpperCase()}${heat.slice(1)}`, `rain/storm risk is ${rain[0].toUpperCase()}${rain.slice(1)}`];
  if (warningLevel) reasons.push(`official warning signal is ${warningLevel[0].toUpperCase()}${warningLevel.slice(1)}`);
  return `Overall risk is ${consensus[0].toUpperCase()}${consensus.slice(1)} because ${reasons.join(", ")}.`;
}

function scoreOfficialWarning(level) {
  if (!level) return "green";
  if (["red", "extreme", "severe"].includes(level)) return "red";
  if (["orange", "warning"].includes(level)) return "orange";
  if (["yellow", "watch", "advisory"].includes(level)) return "yellow";
  return "green";
}

function describeDisagreement(sourceRecords) {
  const eventDay = sourceRecords.flatMap((source) => source.daily.filter((day) => day.is_event_day));
  const highs = eventDay.map((day) => day.high_c).filter((value) => value !== null && value !== undefined);
  const rains = eventDay.map((day) => day.max_precip_probability).filter((value) => value !== null && value !== undefined);
  const risks = sourceRecords.map((record) => riskWeight(record.derived_risk));
  const reasons = [];
  if (risks.length && Math.max(...risks) - Math.min(...risks) >= 2) reasons.push("forecast sources differ by two or more risk levels");
  if (highs.length >= 2 && Math.max(...highs) - Math.min(...highs) >= 4) reasons.push(`event-day temperatures differ by ${Math.round(Math.max(...highs) - Math.min(...highs))}C`);
  if (rains.length >= 2 && Math.max(...rains) - Math.min(...rains) >= 25) reasons.push(`rain probability differs by ${Math.round(Math.max(...rains) - Math.min(...rains))}%`);
  return {
    disagree: reasons.length > 0,
    reason: reasons.length ? reasons.join("; ") : "Sources are broadly aligned.",
  };
}

async function fetchStaticWarning(event) {
  if (event.country !== "United States") {
    return { source: "Authority link", status: "link-only", level: null, title: null, url: event.official_warning_url, items: [] };
  }
  try {
    const payload = await fetchJson(`https://api.weather.gov/alerts/active?point=${event.latitude},${event.longitude}`);
    const features = payload.features || [];
    if (!features.length) return { source: "NWS", status: "clear", level: null, title: null, url: event.official_warning_url, items: [] };
    const items = features.map((feature) => {
      const props = feature.properties || {};
      const severity = (props.severity || "").toLowerCase();
      let level = "yellow";
      if (severity === "extreme") level = "red";
      else if (severity === "severe") level = "orange";
      return {
        title: props.event || "Weather alert",
        level,
        url: props["@id"] || event.official_warning_url,
      };
    });
    const top = items.sort((a, b) => riskWeight(b.level) - riskWeight(a.level))[0];
    return { source: "NWS", status: "active", level: top.level, title: top.title, url: top.url, items };
  } catch {
    return { source: "Authority link", status: "unavailable", level: null, title: null, url: event.official_warning_url, items: [] };
  }
}

async function fetchStaticForecast(event, source) {
  const [, sourceName, endpoint] = source;
  const params = new URLSearchParams({
    latitude: event.latitude,
    longitude: event.longitude,
    timezone: event.timezone,
    forecast_days: "16",
    hourly: "temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_gusts_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_probability_max,wind_gusts_10m_max",
    wind_speed_unit: "kmh",
  });
  const payload = await fetchJson(`${endpoint}?${params.toString()}`);
  const daily = summarizeDaily(payload.daily, event);
  const eventWindow = summarizeEventWindow(payload.hourly, event);
  const heatRisk = scoreHeat(eventWindow.max_temp_c, eventWindow.max_feels_like_c);
  const rainRisk = scoreRainStorm(eventWindow.max_precip_probability, eventWindow.max_wind_gust_kph, eventWindow.weather_codes);
  return {
    source_name: sourceName,
    daily,
    event_window: eventWindow,
    heat_risk: heatRisk,
    rain_storm_risk: rainRisk,
    derived_risk: maxRisk([heatRisk, rainRisk]),
  };
}

async function buildStaticDashboard(previousEvents = {}) {
  const rawEvents = await loadStaticEvents();
  const weatherCache = new Map();
  const warningCache = new Map();
  const eventPayloads = [];

  for (const event of rawEvents) {
    const sources = [];
    for (const source of OPEN_METEO_SOURCES) {
      const cacheKey = `${source[0]}:${event.latitude}:${event.longitude}:${event.timezone}`;
      if (!weatherCache.has(cacheKey)) {
        weatherCache.set(cacheKey, fetchStaticForecast(event, source).catch(() => null));
      }
      const result = await weatherCache.get(cacheKey);
      if (result) sources.push(result);
    }

    const warningKey = `${event.country}:${event.latitude}:${event.longitude}`;
    if (!warningCache.has(warningKey)) {
      warningCache.set(warningKey, fetchStaticWarning(event));
    }
    const officialWarning = await warningCache.get(warningKey);
    const previous = previousEvents[event.event_id];
    const heatRisk = maxRisk(sources.map((source) => source.heat_risk));
    const rainRisk = maxRisk(sources.map((source) => source.rain_storm_risk));
    const forecastRisk = maxRisk(sources.map((source) => source.derived_risk));
    const warningRisk = scoreOfficialWarning(officialWarning.level);
    const consensusRisk = maxRisk([forecastRisk, warningRisk]);
    const disagreement = describeDisagreement(sources);
    eventPayloads.push({
      ...event,
      city_image: { image_url: "" },
      sources,
      official_warning: officialWarning,
      heat_risk: heatRisk,
      rain_storm_risk: rainRisk,
      consensus_risk: consensusRisk,
      consensus_reason: describeConsensus(consensusRisk, heatRisk, rainRisk, officialWarning.level),
      official_warning_level: officialWarning.level,
      official_warning_title: officialWarning.title,
      source_disagreement: disagreement.disagree,
      source_disagreement_reason: disagreement.reason,
      source_agreement_level: disagreement.disagree ? "disagree" : "aligned",
      delta_since_last_refresh: describeDelta(previous, consensusRisk, heatRisk, rainRisk, officialWarning.level),
    });
  }

  eventPayloads.sort((a, b) => a.event_date.localeCompare(b.event_date) || riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk) || a.city_label.localeCompare(b.city_label));
  const counts = { green: 0, yellow: 0, orange: 0, red: 0 };
  let officialWarningCount = 0;
  const changes = [];
  eventPayloads.forEach((event) => {
    counts[event.consensus_risk] += 1;
    if (event.official_warning_level) officialWarningCount += 1;
    if (event.delta_since_last_refresh !== "Initial forecast snapshot" && event.delta_since_last_refresh !== "No major change") {
      changes.push({ city_label: event.city_label, delta: event.delta_since_last_refresh });
    }
  });

  return {
    title: "Community Celebrations Weather Tracker v1.",
    last_updated: new Date().toISOString(),
    events: eventPayloads,
    summary: {
      counts,
      official_warning_count: officialWarningCount,
      biggest_changes: changes.slice(0, 8),
    },
  };
}

function mergeDaily(primaryDaily, eventDates) {
  return primaryDaily.map((day) => {
    const eventDay = eventDates.includes(day.date);
    const dayBefore = eventDates.some((eventDate) => {
      const compare = new Date(`${eventDate}T12:00:00`);
      compare.setDate(compare.getDate() - 1);
      return compare.toISOString().slice(0, 10) === day.date;
    });
    return { ...day, is_event_day: eventDay, is_day_before_event: dayBefore };
  });
}

function selectStripDaysForRange(daily, eventDates) {
  if (!daily.length) return [];
  let lastEventIndex = -1;
  daily.forEach((day, index) => {
    if (eventDates.includes(day.date)) lastEventIndex = index;
  });
  if (lastEventIndex === -1) return daily.slice(0, 10);
  const end = lastEventIndex + 1;
  const start = Math.max(0, end - 10);
  return daily.slice(start, end);
}

function buildGroupedRows(events) {
  const grouped = groupBy(events, (event) => `${event.city_label}|${event.country}`);
  return [...grouped.entries()].map(([key, cityEvents]) => {
    cityEvents.sort((a, b) => a.event_date.localeCompare(b.event_date));
    const primaryEvent = [...cityEvents].sort((a, b) => riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk) || a.event_date.localeCompare(b.event_date))[0];
    const eventDates = cityEvents.map((event) => event.event_date);
    const mergedDaily = mergeDaily(primaryEvent.sources[0]?.daily || [], eventDates);
    const officialWarning = [...cityEvents].map((event) => event.official_warning).sort((a, b) => riskWeight(b?.level) - riskWeight(a?.level))[0];
    return {
      groupId: key,
      city_label: primaryEvent.city_label,
      country: primaryEvent.country,
      region: primaryEvent.region,
      timezone: primaryEvent.timezone,
      coordinates: { latitude: primaryEvent.latitude ?? primaryEvent.coordinates?.latitude, longitude: primaryEvent.longitude ?? primaryEvent.coordinates?.longitude },
      city_image: primaryEvent.city_image,
      events: cityEvents,
      primaryEvent,
      eventDates,
      datesLabel: eventDates.map((value) => getLocalDateParts(value).label).join(" + "),
      stripDays: selectStripDaysForRange(mergedDaily, eventDates),
      consensus_risk: primaryEvent.consensus_risk,
      heat_risk: maxRisk(cityEvents.map((event) => event.heat_risk)),
      rain_storm_risk: maxRisk(cityEvents.map((event) => event.rain_storm_risk)),
      official_warning: officialWarning,
      delta_since_last_refresh: unique(cityEvents.map((event) => event.delta_since_last_refresh).filter(Boolean)).join(" • ") || "No major change",
    };
  }).sort((a, b) => riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk) || a.city_label.localeCompare(b.city_label));
}

function dayChip(day) {
  const classNames = ["day-chip"];
  if (day.is_event_day) classNames.push("event-day");
  if (day.is_day_before_event) classNames.push("day-before");
  return `
    <div class="${classNames.join(" ")}">
      <div class="day-top"><span class="chip-label">${day.label}</span><span>${day.condition_icon}</span></div>
      ${riskPill(day.risk)}
      <span class="chip-temp">${formatTemp(day.high_c)} / ${formatTemp(day.low_c)}</span>
      <span class="chip-condition" title="${day.condition}">${compactCondition(day.condition)}</span>
    </div>
  `;
}

function populateFilters(rows) {
  dateFilter.innerHTML = '<option value="all">All dates</option>';
  regionFilter.innerHTML = '<option value="all">All regions</option>';
  unique(rows.flatMap((row) => row.eventDates)).forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    dateFilter.append(option);
  });
  unique(rows.map((row) => row.region)).forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    regionFilter.append(option);
  });
}

function applyFilters() {
  const dateValue = dateFilter.value;
  const regionValue = regionFilter.value;
  const riskValue = riskFilter.value;
  const searchValue = searchFilter.value.trim().toLowerCase();
  state.filteredRows = state.groupedRows
    .filter((row) => {
      if (dateValue !== "all" && !row.eventDates.includes(dateValue)) return false;
      if (regionValue !== "all" && row.region !== regionValue) return false;
      if (riskValue !== "all" && row.consensus_risk !== riskValue) return false;
      if (searchValue && !`${row.city_label} ${row.country}`.toLowerCase().includes(searchValue)) return false;
      return true;
    })
    .sort((a, b) => riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk) || a.city_label.localeCompare(b.city_label));
  renderTable();
  renderMapMarkers();
}

function renderTable() {
  eventsBody.innerHTML = "";
  for (const rowData of state.filteredRows) {
    const strip = rowData.stripDays.map((day) => dayChip(day)).join("");
    const row = document.createElement("tr");
    row.innerHTML = `
      <td class="city-cell"><strong>${rowData.city_label}</strong><span>${rowData.country}</span><div><button class="detail-button compact" data-group-id="${rowData.groupId}">Details</button></div></td>
      <td><strong>${rowData.datesLabel}</strong></td>
      <td><strong>${rowData.primaryEvent.start_local} - ${rowData.primaryEvent.end_local}</strong></td>
      <td>${riskPill(rowData.consensus_risk)}${actionBadge(rowData.consensus_risk)}</td>
      <td>${warningPill(rowData.official_warning)}</td>
      <td>${riskPill(rowData.heat_risk)}${actionBadge(rowData.heat_risk)}</td>
      <td>${riskPill(rowData.rain_storm_risk)}${actionBadge(rowData.rain_storm_risk)}</td>
      <td><div class="strip compact-strip">${strip}</div></td>
      <td>${rowData.delta_since_last_refresh}</td>
    `;
    eventsBody.append(row);
  }
  document.querySelectorAll("[data-group-id]").forEach((button) => {
    button.addEventListener("click", () => openDrawer(button.dataset.groupId));
  });
}

function setupGuidance(event) {
  const dayBefore = (event.sources[0]?.daily || []).find((day) => {
    const compare = new Date(`${event.event_date}T12:00:00`);
    compare.setDate(compare.getDate() - 1);
    return compare.toISOString().slice(0, 10) === day.date;
  });
  if (!dayBefore) return '<p class="tiny-note">No separate setup-day forecast yet for this event.</p>';
  const notes = [];
  if (riskWeight(dayBefore.risk) >= 2) notes.push(`Setup day is ${ACTION_TEXT[dayBefore.risk].toLowerCase()} due to ${compactCondition(dayBefore.condition).toLowerCase()}.`);
  if ((dayBefore.max_precip_probability ?? 0) >= 45) notes.push(`Rain setup risk is ${Math.round(dayBefore.max_precip_probability)}%.`);
  if ((dayBefore.high_c ?? 0) >= 31) notes.push(`Heat setup risk reaches ${formatTemp(dayBefore.high_c)}.`);
  if (!notes.length) notes.push("Setup day looks manageable based on the latest forecast.");
  return notes.map((note) => `<p class="tiny-note">${note}</p>`).join("");
}

function renderHourlyPoints(points) {
  if (!points?.length) return '<div class="empty-state">No hourly detail available for this window yet.</div>';
  return `<div class="hourly-grid">${points.map((point) => `<div class="hour-card"><strong>${point.time_local}</strong><span>${point.condition_icon} ${compactCondition(point.condition)}</span><span>${formatTemp(point.temperature_c)}</span><span>Rain ${point.precip_probability ?? "—"}%</span></div>`).join("")}</div>`;
}

function eventWindowCard(event) {
  const source = event.sources[0];
  const window = source?.event_window || {};
  return `<div class="detail-card wide"><h3>Event Window Forecast</h3><p class="detail-lead">${event.event_date} • ${event.start_local}-${event.end_local} local time • ${window.primary_condition_icon || "❔"} ${window.primary_condition || "Unavailable"}</p><div class="metric-row"><div class="metric-box"><span>Max temp</span><strong>${formatTemp(window.max_temp_c)}</strong></div><div class="metric-box"><span>Feels like</span><strong>${formatTemp(window.max_feels_like_c)}</strong></div><div class="metric-box"><span>Rain peak</span><strong>${window.max_precip_probability ?? "—"}%</strong></div><div class="metric-box"><span>Gust peak</span><strong>${window.max_wind_gust_kph ?? "—"} km/h</strong></div></div><p class="tiny-note">Expanded hourly monitoring from 08:00 to 20:00 local time.</p>${renderHourlyPoints(window.hourly_points)}</div>`;
}

function officialWarningCard(event) {
  const warningLink = event.official_warning_url || event.official_warning?.url;
  return `<div class="detail-card"><h3>Official Warning Status</h3><p>${warningPill(event.official_warning)}</p><p>${event.official_warning?.title || "No active machine-readable warning found at refresh time."}</p><p>${warningLink ? `<a href="${warningLink}" target="_blank" rel="noreferrer">Open authority source</a>` : "Authority link unavailable"}</p></div>`;
}

function decisionSignalsCard(event) {
  return `<div class="detail-card"><h3>Decision Signals</h3><div class="signal-pair"><div><span class="tiny-note">Heat</span>${riskPill(event.heat_risk)}${actionBadge(event.heat_risk)}</div><div><span class="tiny-note">Rain / Storm</span>${riskPill(event.rain_storm_risk)}${actionBadge(event.rain_storm_risk)}</div></div><div class="consensus-box"><span class="tiny-note">Overall risk</span>${riskPill(event.consensus_risk)}${actionBadge(event.consensus_risk)}<p>${event.consensus_reason}</p></div><p class="tiny-note">${event.source_disagreement_reason || "Forecast sources broadly align for this event day."}</p><p>Latest change: ${event.delta_since_last_refresh || "No major change"}</p></div>`;
}

function sourceItem(source) {
  return `<div class="source-item"><h4>${source.source_name}</h4><div class="metric-row source-metrics"><div class="metric-box"><span>Overall</span>${riskPill(source.derived_risk)}${actionBadge(source.derived_risk)}</div><div class="metric-box"><span>Heat</span>${riskPill(source.heat_risk)}${actionBadge(source.heat_risk)}</div><div class="metric-box"><span>Rain / Storm</span>${riskPill(source.rain_storm_risk)}${actionBadge(source.rain_storm_risk)}</div></div><p>${source.event_window.primary_condition_icon} ${source.event_window.primary_condition}</p><p>Window max ${formatTemp(source.event_window.max_temp_c)} • feels like ${formatTemp(source.event_window.max_feels_like_c)}</p><p>Rain ${source.event_window.max_precip_probability ?? "—"}% • Gust ${source.event_window.max_wind_gust_kph ?? "—"} km/h</p>${renderHourlyPoints(source.event_window.hourly_points)}</div>`;
}

function renderCityStrip(event) {
  const mergedDaily = mergeDaily(event.sources[0]?.daily || [], [event.event_date]);
  const stripDays = selectStripDaysForRange(mergedDaily, [event.event_date]);
  return `<section class="panel"><div class="panel-header"><h3>Planning Strip</h3><p>Latest city outlook around the event day.</p></div>${setupGuidance(event)}<div class="strip detail-strip">${stripDays.map((day) => dayChip(day)).join("")}</div></section>`;
}

function renderEventSection(event) {
  return `<section class="panel event-section"><div class="panel-header"><h3>${getLocalDateParts(event.event_date).long}</h3><p>${event.start_local}-${event.end_local} • ${event.timezone}</p></div><div class="detail-grid">${eventWindowCard(event)}${officialWarningCard(event)}${decisionSignalsCard(event)}</div>${renderCityStrip(event)}<div class="panel inset-panel"><div class="panel-header"><h3>Source Comparison</h3><p>Event day comparison for ${event.event_date}. Overall is the source-level result. Heat and Rain / Storm show what is driving it.</p></div><div class="source-list">${event.sources.map((source) => sourceItem(source)).join("")}</div></div></section>`;
}

async function fetchCityImage(cityLabel) {
  const title = WIKIPEDIA_TITLES[cityLabel];
  if (!title) return "";
  try {
    const payload = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}`);
    return payload.thumbnail?.source || payload.originalimage?.source || "";
  } catch {
    return "";
  }
}

async function openDrawer(groupId) {
  const rowData = state.groupedRows.find((row) => row.groupId === groupId);
  if (!rowData) return;
  if (!rowData.city_image?.image_url) {
    rowData.city_image = { image_url: await fetchCityImage(rowData.city_label) };
  }
  const photoUrl = rowData.city_image?.image_url || null;
  drawerContent.innerHTML = `<section class="hero-card"><div class="hero-image" style="${photoUrl ? `background-image:url('${photoUrl}')` : "background-image:linear-gradient(135deg,#396781,#cf6d2b);"}"><div class="hero-copy"><p class="eyebrow">${rowData.region}</p><h2 class="drawer-city">${rowData.city_label}</h2><p>${rowData.country} • ${rowData.datesLabel}</p></div></div></section>${rowData.events.map((event) => renderEventSection(event)).join("")}`;
  drawer.classList.remove("hidden");
  drawer.setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  drawer.classList.add("hidden");
  drawer.setAttribute("aria-hidden", "true");
}

function renderLastUpdated(value) {
  if (!value) {
    lastUpdated.textContent = "No forecast snapshot yet.";
    return;
  }
  lastUpdated.textContent = `Last updated: ${new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
}

function initMap() {
  if (state.map || !window.L) return;
  state.map = window.L.map(mapCanvas).setView([20, 10], 2);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(state.map);
  state.mapMarkers = window.L.layerGroup().addTo(state.map);
}

function renderMapMarkers() {
  if (!state.mapMarkers || state.currentView !== "map") return;
  state.mapMarkers.clearLayers();
  if (!state.filteredRows.length) {
    mapEmpty.hidden = false;
    return;
  }
  mapEmpty.hidden = true;
  const bounds = [];
  state.filteredRows.forEach((row) => {
    const lat = row.coordinates.latitude;
    const lon = row.coordinates.longitude;
    if (lat === undefined || lon === undefined) return;
    const color = { green: "#3c8b56", yellow: "#d0a33a", orange: "#cf6d2b", red: "#bc3a32" }[row.consensus_risk] || "#2f617a";
    const primary = row.primaryEvent;
    const eventWindow = primary.sources[0]?.event_window || {};
    const warning = row.official_warning;
    const warningLine = warning?.level
      ? `<p class="map-popup-meta"><strong>Official warning:</strong> ${warning.title || ACTION_TEXT[warning.level]}</p>`
      : `<p class="map-popup-meta"><strong>Official warning:</strong> None at last refresh</p>`;
    const marker = window.L.circleMarker([lat, lon], {
      radius: 11,
      color,
      fillColor: color,
      fillOpacity: 0.9,
      weight: 2,
    });
    marker.bindPopup(
      `
        <div class="map-popup-card">
          <p class="map-popup-kicker">${row.region}</p>
          <h3>${row.city_label}</h3>
          <p class="map-popup-dates">${row.datesLabel}</p>
          <div class="map-popup-risk-row">
            ${riskPill(row.consensus_risk)}
            <span class="map-popup-action">${ACTION_TEXT[row.consensus_risk]}</span>
          </div>
          <p class="map-popup-weather">${eventWindow.primary_condition_icon || "❔"} ${eventWindow.primary_condition || "Unavailable"} • ${formatTemp(eventWindow.max_temp_c)}</p>
          <p class="map-popup-meta"><strong>Event hours:</strong> ${primary.start_local}-${primary.end_local} local</p>
          ${warningLine}
        </div>
      `,
      { className: "executive-popup" }
    );
    marker.addTo(state.mapMarkers);
    bounds.push([lat, lon]);
  });
  if (bounds.length) state.map.fitBounds(bounds, { padding: [30, 30] });
}

function setView(mode) {
  state.currentView = mode;
  tablePanel.hidden = mode !== "table";
  mapPanel.hidden = mode !== "map";
  tableViewButton.classList.toggle("active", mode === "table");
  mapViewButton.classList.toggle("active", mode === "map");
  if (mode === "map") {
    initMap();
    setTimeout(() => {
      state.map?.invalidateSize();
      renderMapMarkers();
    }, 50);
  }
}

async function loadDashboard() {
  try {
    const response = await fetch("/api/dashboard");
    if (!response.ok) throw new Error("API unavailable");
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error);
    state.dashboard = payload;
    state.dataMode = "api";
  } catch {
    const previous = JSON.parse(localStorage.getItem("weather-dashboard-static") || "{}");
    state.dashboard = await buildStaticDashboard(previous.eventsById || {});
    state.dataMode = "static";
    const eventsById = Object.fromEntries(state.dashboard.events.map((event) => [event.event_id, event]));
    localStorage.setItem("weather-dashboard-static", JSON.stringify({ last_updated: state.dashboard.last_updated, eventsById }));
  }
  state.groupedRows = buildGroupedRows(state.dashboard.events);
  populateFilters(state.groupedRows);
  renderSummary();
  renderChanges();
  renderLastUpdated(state.dashboard.last_updated);
  applyFilters();
}

async function refreshDashboard() {
  refreshButton.disabled = true;
  refreshButton.textContent = "Refreshing…";
  try {
    if (state.dataMode === "api") {
      const response = await fetch("/api/refresh?force=true", { method: "POST" });
      const payload = await response.json();
      if (payload.error) throw new Error(payload.error);
      state.dashboard = payload;
    } else {
      const previous = JSON.parse(localStorage.getItem("weather-dashboard-static") || "{}");
      state.dashboard = await buildStaticDashboard(previous.eventsById || {});
      const eventsById = Object.fromEntries(state.dashboard.events.map((event) => [event.event_id, event]));
      localStorage.setItem("weather-dashboard-static", JSON.stringify({ last_updated: state.dashboard.last_updated, eventsById }));
    }
    state.groupedRows = buildGroupedRows(state.dashboard.events);
    renderSummary();
    renderChanges();
    renderLastUpdated(state.dashboard.last_updated);
    applyFilters();
  } catch (error) {
    lastUpdated.textContent = `Refresh failed: ${error.message}`;
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Refresh data";
  }
}

function syncUnitButtons() {
  document.querySelectorAll(".unit-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.unit === state.unit);
  });
}

document.querySelectorAll(".unit-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.unit = button.dataset.unit;
    localStorage.setItem("weather-unit", state.unit);
    syncUnitButtons();
    if (state.dashboard) {
      renderSummary();
      renderChanges();
      renderTable();
      renderMapMarkers();
    }
  });
});

dateFilter.addEventListener("change", applyFilters);
regionFilter.addEventListener("change", applyFilters);
riskFilter.addEventListener("change", applyFilters);
searchFilter.addEventListener("input", applyFilters);
refreshButton.addEventListener("click", refreshDashboard);
drawerBackdrop.addEventListener("click", closeDrawer);
drawerClose.addEventListener("click", closeDrawer);
tableViewButton.addEventListener("click", () => setView("table"));
mapViewButton.addEventListener("click", () => setView("map"));

syncUnitButtons();
setView("table");
loadDashboard();
