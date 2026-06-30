const state = {
  unit: localStorage.getItem("weather-unit") || "c",
  dashboard: null,
  groupedRows: [],
  filteredRows: [],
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

const ACTION_TEXT = {
  red: "Take Action",
  orange: "Be Prepared",
  yellow: "Be Aware",
  green: "Clear",
};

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

function riskWeight(level) {
  return { green: 0, yellow: 1, orange: 2, red: 3 }[level] ?? 0;
}

function unique(values) {
  return [...new Set(values)];
}

function renderSummaryCard(title, value, description, riskClass = "") {
  const card = document.createElement("div");
  card.className = "summary-card";
  card.innerHTML = `
    <span class="chip-label">${title}</span>
    <strong class="${riskClass}">${value}</strong>
    <p>${description}</p>
  `;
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

function riskPill(level, extraClass = "risk-pill", labelText = null) {
  const label = labelText || (level ? `${level[0].toUpperCase()}${level.slice(1)}` : "None");
  const css = level ? `${extraClass} risk-${level}` : `${extraClass} warning-neutral`;
  return `<span class="${css}">${label}</span>`;
}

function actionBadge(level) {
  return `<span class="action-text">${ACTION_TEXT[level] || ""}</span>`;
}

function warningPill(warning) {
  if (!warning || !warning.level) {
    return '<span class="warning-pill warning-neutral">No active warning</span>';
  }
  return `<span class="warning-pill warning-${warning.level}">${warning.title || "Official warning"}</span>`;
}

function compactCondition(label) {
  if (!label) return "Unknown";
  return label.replace("Thunderstorm", "Storm").replace("Partly cloudy", "Partly");
}

function dayChip(day) {
  const classNames = ["day-chip"];
  if (day.is_event_day) classNames.push("event-day");
  if (day.is_day_before_event) classNames.push("day-before");
  return `
    <div class="${classNames.join(" ")}">
      <div class="day-top">
        <span class="chip-label">${day.label}</span>
        <span>${day.condition_icon}</span>
      </div>
      ${riskPill(day.risk)}
      <span class="chip-temp">${formatTemp(day.high_c)} / ${formatTemp(day.low_c)}</span>
      <span class="chip-condition" title="${day.condition}">${compactCondition(day.condition)}</span>
    </div>
  `;
}

function selectStripDaysForRange(daily, eventDates) {
  if (!daily.length) return [];
  const lastEventIndex = daily.findLastIndex
    ? daily.findLastIndex((day) => eventDates.includes(day.date))
    : (() => {
        let found = -1;
        daily.forEach((day, index) => {
          if (eventDates.includes(day.date)) found = index;
        });
        return found;
      })();
  if (lastEventIndex === -1) return daily.slice(0, 10);
  const end = lastEventIndex + 1;
  const start = Math.max(0, end - 10);
  return daily.slice(start, end);
}

function mergeDaily(primaryDaily, eventDates) {
  return primaryDaily.map((day) => {
    const prevDate = new Date(day.date);
    prevDate.setDate(prevDate.getDate() + 1);
    const dayBeforeForAnyEvent = eventDates.some((eventDate) => {
      const eventDay = new Date(eventDate);
      const compare = new Date(eventDay);
      compare.setDate(compare.getDate() - 1);
      return compare.toISOString().slice(0, 10) === day.date;
    });
    return {
      ...day,
      is_event_day: eventDates.includes(day.date),
      is_day_before_event: dayBeforeForAnyEvent,
    };
  });
}

function buildGroupedRows(events) {
  const map = new Map();
  for (const event of events) {
    const key = `${event.city_label}|${event.country}`;
    if (!map.has(key)) {
      map.set(key, {
        groupId: key,
        city_label: event.city_label,
        country: event.country,
        region: event.region,
        timezone: event.timezone,
        city_image: event.city_image,
        coordinates: event.coordinates,
        events: [],
      });
    }
    map.get(key).events.push(event);
  }

  const groupedRows = [...map.values()].map((group) => {
    group.events.sort((a, b) => a.event_date.localeCompare(b.event_date));
    const primaryEvent = [...group.events].sort((a, b) => riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk) || a.event_date.localeCompare(b.event_date))[0];
    const eventDates = group.events.map((event) => event.event_date);
    const mergedDaily = mergeDaily(primaryEvent.sources[0].daily, eventDates);
    const warning = [...group.events]
      .map((event) => event.official_warning)
      .sort((a, b) => riskWeight(b?.level) - riskWeight(a?.level))[0];

    const uniqueChanges = unique(group.events.map((event) => event.delta_since_last_refresh).filter(Boolean));
    return {
      ...group,
      primaryEvent,
      eventDates,
      datesLabel: eventDates.map((value) => new Date(`${value}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" })).join(" + "),
      stripDays: selectStripDaysForRange(mergedDaily, eventDates),
      consensus_risk: primaryEvent.consensus_risk,
      consensus_reason: primaryEvent.consensus_reason,
      heat_risk: group.events.reduce((best, event) => (riskWeight(event.heat_risk) > riskWeight(best) ? event.heat_risk : best), "green"),
      rain_storm_risk: group.events.reduce((best, event) => (riskWeight(event.rain_storm_risk) > riskWeight(best) ? event.rain_storm_risk : best), "green"),
      official_warning: warning,
      source_disagreement: group.events.some((event) => event.source_disagreement),
      source_disagreement_reason: unique(group.events.map((event) => event.source_disagreement_reason).filter((value) => value && value !== "Sources are broadly aligned.")).join(" • ") || "Sources are broadly aligned.",
      delta_since_last_refresh: uniqueChanges.length ? uniqueChanges.join(" • ") : "No major change",
      latest_event_date: eventDates[eventDates.length - 1],
    };
  });

  groupedRows.sort((a, b) => {
    const riskDiff = riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk);
    if (riskDiff !== 0) return riskDiff;
    const dateDiff = a.eventDates[0].localeCompare(b.eventDates[0]);
    if (dateDiff !== 0) return dateDiff;
    return a.city_label.localeCompare(b.city_label);
  });

  return groupedRows;
}

function populateFilters(rows) {
  const dates = unique(rows.flatMap((row) => row.eventDates));
  const regions = unique(rows.map((row) => row.region));

  if (dateFilter.options.length === 1) {
    dates.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      dateFilter.append(option);
    });
  }

  if (regionFilter.options.length === 1) {
    regions.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      regionFilter.append(option);
    });
  }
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
      if (searchValue) {
        const haystack = `${row.city_label} ${row.country}`.toLowerCase();
        if (!haystack.includes(searchValue)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const riskDiff = riskWeight(b.consensus_risk) - riskWeight(a.consensus_risk);
      if (riskDiff !== 0) return riskDiff;
      return a.city_label.localeCompare(b.city_label);
    });

  renderTable();
}

function renderTable() {
  eventsBody.innerHTML = "";
  for (const rowData of state.filteredRows) {
    const strip = rowData.stripDays.map((day) => dayChip(day)).join("");
    const row = document.createElement("tr");
    row.innerHTML = `
      <td class="city-cell">
        <strong>${rowData.city_label}</strong>
        <span>${rowData.country}</span>
        <div><button class="detail-button compact" data-group-id="${rowData.groupId}">Details</button></div>
      </td>
      <td>
        <strong>${rowData.datesLabel}</strong>
      </td>
      <td>
        <strong>${rowData.primaryEvent.start_local} - ${rowData.primaryEvent.end_local}</strong>
      </td>
      <td>
        ${riskPill(rowData.consensus_risk)}
        ${actionBadge(rowData.consensus_risk)}
      </td>
      <td>
        ${warningPill(rowData.official_warning)}
      </td>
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

function renderHourlyPoints(points) {
  if (!points?.length) {
    return '<div class="empty-state">No hourly detail available for this window yet.</div>';
  }
  return `
    <div class="hourly-grid">
      ${points
        .map(
          (point) => `
            <div class="hour-card">
              <strong>${point.time_local}</strong>
              <span>${point.condition_icon} ${compactCondition(point.condition)}</span>
              <span>${formatTemp(point.temperature_c)}</span>
              <span>Rain ${point.precip_probability ?? "—"}%</span>
            </div>
          `
        )
        .join("")}
    </div>
  `;
}

function setupGuidance(event) {
  const source = event.sources[0];
  const dayBefore = source.daily.find((day) => day.is_day_before_event);
  if (!dayBefore) {
    return '<p class="tiny-note">No separate setup-day forecast yet for this event.</p>';
  }

  const notes = [];
  if (riskWeight(dayBefore.risk) >= 2) {
    notes.push(`Setup day is ${ACTION_TEXT[dayBefore.risk].toLowerCase()} due to ${compactCondition(dayBefore.condition).toLowerCase()}.`);
  }
  if ((dayBefore.max_precip_probability ?? 0) >= 45) {
    notes.push(`Rain setup risk is ${Math.round(dayBefore.max_precip_probability)}%.`);
  }
  if ((dayBefore.high_c ?? 0) >= 31) {
    notes.push(`Heat setup risk reaches ${formatTemp(dayBefore.high_c)}.`);
  }

  if (!notes.length) {
    notes.push("Setup day looks manageable based on the latest forecast.");
  }

  return notes.map((note) => `<p class="tiny-note">${note}</p>`).join("");
}

function eventWindowCard(event) {
  const source = event.sources[0];
  const window = source.event_window;
  return `
    <div class="detail-card wide">
      <h3>Event Window Forecast</h3>
      <p class="detail-lead">${event.event_date} • ${event.start_local}-${event.end_local} local time • ${window.primary_condition_icon} ${window.primary_condition}</p>
      <div class="metric-row">
        <div class="metric-box"><span>Max temp</span><strong>${formatTemp(window.max_temp_c)}</strong></div>
        <div class="metric-box"><span>Feels like</span><strong>${formatTemp(window.max_feels_like_c)}</strong></div>
        <div class="metric-box"><span>Rain peak</span><strong>${window.max_precip_probability ?? "—"}%</strong></div>
        <div class="metric-box"><span>Gust peak</span><strong>${window.max_wind_gust_kph ?? "—"} km/h</strong></div>
      </div>
      <p class="tiny-note">Expanded hourly monitoring from 08:00 to 20:00 local time.</p>
      ${renderHourlyPoints(window.hourly_points)}
    </div>
  `;
}

function officialWarningCard(event) {
  const warningLink = event.official_warning_url || event.official_warning?.url;
  return `
    <div class="detail-card">
      <h3>Official Warning Status</h3>
      <p>${warningPill(event.official_warning)}</p>
      <p>${event.official_warning?.title || "No active machine-readable warning found at refresh time."}</p>
      <p>${warningLink ? `<a href="${warningLink}" target="_blank" rel="noreferrer">Open authority source</a>` : "Authority link unavailable"}</p>
    </div>
  `;
}

function decisionSignalsCard(event) {
  return `
    <div class="detail-card">
      <h3>Decision Signals</h3>
      <div class="signal-pair">
        <div>
          <span class="tiny-note">Heat</span>
          ${riskPill(event.heat_risk)}
        </div>
        <div>
          <span class="tiny-note">Rain / Storm</span>
          ${riskPill(event.rain_storm_risk)}
        </div>
      </div>
      <div class="consensus-box">
        <span class="tiny-note">Overall risk</span>
        ${riskPill(event.consensus_risk)}
        ${actionBadge(event.consensus_risk)}
        <p>${event.consensus_reason}</p>
      </div>
      <p class="tiny-note">${event.source_disagreement ? event.source_disagreement_reason : "Forecast sources broadly align for this event day."}</p>
      <p>Latest change: ${event.delta_since_last_refresh || "No major change"}</p>
    </div>
  `;
}

function sourceItem(source) {
  return `
    <div class="source-item">
      <h4>${source.source_name}</h4>
      <div class="metric-row source-metrics">
        <div class="metric-box">
          <span>Overall</span>
          ${riskPill(source.derived_risk)}
          ${actionBadge(source.derived_risk)}
        </div>
        <div class="metric-box">
          <span>Heat</span>
          ${riskPill(source.heat_risk)}
          ${actionBadge(source.heat_risk)}
        </div>
        <div class="metric-box">
          <span>Rain / Storm</span>
          ${riskPill(source.rain_storm_risk)}
          ${actionBadge(source.rain_storm_risk)}
        </div>
      </div>
      <p>${source.event_window.primary_condition_icon} ${source.event_window.primary_condition}</p>
      <p>Window max ${formatTemp(source.event_window.max_temp_c)} • feels like ${formatTemp(source.event_window.max_feels_like_c)}</p>
      <p>Rain ${source.event_window.max_precip_probability ?? "—"}% • Gust ${source.event_window.max_wind_gust_kph ?? "—"} km/h</p>
      ${renderHourlyPoints(source.event_window.hourly_points)}
    </div>
  `;
}

function renderCityStrip(rowData, event) {
  return `
    <section class="panel">
      <div class="panel-header">
        <h3>Planning Strip</h3>
        <p>Shared city outlook through the latest event day. Event days are outlined.</p>
      </div>
      ${setupGuidance(event)}
      <div class="strip detail-strip">${rowData.stripDays.map((day) => dayChip(day)).join("")}</div>
    </section>
  `;
}

function renderEventSection(event) {
  return `
    <section class="panel event-section">
      <div class="panel-header">
        <h3>${new Date(`${event.event_date}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}</h3>
        <p>${event.start_local}-${event.end_local} • ${event.timezone}</p>
      </div>
      <div class="detail-grid">
        ${eventWindowCard(event)}
        ${officialWarningCard(event)}
        ${decisionSignalsCard(event)}
      </div>
      ${renderCityStrip({
        ...rowDataForEvent(event),
      }, event)}
      <div class="panel inset-panel">
        <div class="panel-header">
          <h3>Source Comparison</h3>
          <p>Event day comparison for ${event.event_date}. Overall is the source-level result. Heat and Rain / Storm show what is driving it.</p>
        </div>
        <div class="source-list">${event.sources.map((source) => sourceItem(source)).join("")}</div>
      </div>
    </section>
  `;
}

function rowDataForEvent(event) {
  const eventDates = [event.event_date];
  const mergedDaily = mergeDaily(event.sources[0].daily, eventDates);
  return {
    stripDays: selectStripDaysForRange(mergedDaily, eventDates),
  };
}

function openDrawer(groupId) {
  const rowData = state.groupedRows.find((row) => row.groupId === groupId);
  if (!rowData) return;
  const photoUrl = rowData.city_image?.image_url || null;
  drawerContent.innerHTML = `
    <section class="hero-card">
      <div class="hero-image" style="${photoUrl ? `background-image:url('${photoUrl}')` : "background-image:linear-gradient(135deg,#396781,#cf6d2b);"}">
        <div class="hero-copy">
          <p class="eyebrow">${rowData.region}</p>
          <h2 class="drawer-city">${rowData.city_label}</h2>
          <p>${rowData.country} • ${rowData.datesLabel}</p>
        </div>
      </div>
    </section>
    ${rowData.events.map((event) => renderEventSection(event)).join("")}
  `;
  drawer.classList.remove("hidden");
  drawer.setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  drawer.classList.add("hidden");
  drawer.setAttribute("aria-hidden", "true");
}

function syncUnitButtons() {
  document.querySelectorAll(".unit-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.unit === state.unit);
  });
}

function renderLastUpdated(value) {
  if (!value) {
    lastUpdated.textContent = "No forecast snapshot yet.";
    return;
  }
  const utc = new Date(value);
  lastUpdated.textContent = `Last updated: ${utc.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
}

async function loadDashboard() {
  const response = await fetch("/api/dashboard");
  const payload = await response.json();
  if (payload.error) {
    lastUpdated.textContent = `Dashboard error: ${payload.error}`;
    return;
  }
  state.dashboard = payload;
  state.groupedRows = buildGroupedRows(payload.events);
  populateFilters(state.groupedRows);
  renderSummary();
  renderChanges();
  renderLastUpdated(payload.last_updated);
  applyFilters();
}

async function refreshDashboard() {
  refreshButton.disabled = true;
  refreshButton.textContent = "Refreshing…";
  try {
    const response = await fetch("/api/refresh?force=true", { method: "POST" });
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error);
    state.dashboard = payload;
    state.groupedRows = buildGroupedRows(payload.events);
    renderSummary();
    renderChanges();
    renderLastUpdated(payload.last_updated);
    applyFilters();
  } catch (error) {
    lastUpdated.textContent = `Refresh failed: ${error.message}`;
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Refresh data";
  }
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
      if (!drawer.classList.contains("hidden")) {
        const openTitle = drawerContent.querySelector(".drawer-city")?.textContent;
        const openRow = state.groupedRows.find((row) => row.city_label === openTitle);
        if (openRow) openDrawer(openRow.groupId);
      }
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

syncUnitButtons();
loadDashboard();
