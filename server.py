#!/usr/bin/env python3
from __future__ import annotations

import csv
import json
import os
import sys
from dataclasses import dataclass
from datetime import date, datetime, time, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


ROOT = Path(__file__).resolve().parent
STATIC_DIR = ROOT / "static"
DATA_DIR = ROOT / "data"
EVENTS_CSV = DATA_DIR / "events.csv"
STATE_JSON = DATA_DIR / "state.json"
USER_AGENT = "community-celebrations-weather-tracker/1.0"
REFRESH_COOLDOWN_SECONDS = 300

EVENT_COLUMNS = [
    "event_name",
    "city_label",
    "country",
    "latitude",
    "longitude",
    "event_date",
    "timezone",
    "start_local",
    "end_local",
    "region",
    "official_warning_url",
    "manual_note",
]

WEATHER_CODES = {
    0: "Clear",
    1: "Mostly clear",
    2: "Partly cloudy",
    3: "Cloudy",
    45: "Fog",
    48: "Rime fog",
    51: "Light drizzle",
    53: "Drizzle",
    55: "Heavy drizzle",
    56: "Freezing drizzle",
    57: "Heavy freezing drizzle",
    61: "Light rain",
    63: "Rain",
    65: "Heavy rain",
    66: "Freezing rain",
    67: "Heavy freezing rain",
    71: "Light snow",
    73: "Snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Rain showers",
    81: "Showers",
    82: "Heavy showers",
    85: "Snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm + hail",
    99: "Severe thunderstorm",
}

WEATHER_ICONS = {
    0: "☀️",
    1: "🌤️",
    2: "⛅",
    3: "☁️",
    45: "🌫️",
    48: "🌫️",
    51: "🌦️",
    53: "🌦️",
    55: "🌧️",
    56: "🌧️",
    57: "🌧️",
    61: "🌦️",
    63: "🌧️",
    65: "🌧️",
    66: "🌧️",
    67: "🌧️",
    71: "🌨️",
    73: "🌨️",
    75: "❄️",
    77: "❄️",
    80: "🌦️",
    81: "🌧️",
    82: "⛈️",
    85: "🌨️",
    86: "❄️",
    95: "⛈️",
    96: "⛈️",
    99: "⛈️",
}

RISK_ORDER = {"green": 0, "yellow": 1, "orange": 2, "red": 3}
RISK_LABELS = {
    "green": "Green",
    "yellow": "Yellow",
    "orange": "Orange",
    "red": "Red",
}

COUNTRY_WARNING_URLS = {
    "Australia": "https://www.bom.gov.au/australia/warnings/",
    "Belgium": "https://www.meteo.be/en/weather/warnings",
    "Brazil": "https://alertas2.inmet.gov.br/",
    "Canada": "https://weather.gc.ca/warnings/index_e.html",
    "Chile": "https://www.meteochile.gob.cl/",
    "France": "https://vigilance.meteofrance.fr/en",
    "Germany": "https://www.dwd.de/EN/weather/warnings_germany/warnings_germany.html",
    "India": "https://mausam.imd.gov.in/",
    "Indonesia": "https://www.bmkg.go.id/cuaca/peringatan-dini-cuaca.bmkg",
    "Japan": "https://www.jma.go.jp/bosai/warning/",
    "Malaysia": "https://www.met.gov.my/en/forecast/warning/",
    "Mexico": "https://smn.conagua.gob.mx/en/",
    "Peru": "https://www.senamhi.gob.pe/?p=aviso-meteorologico-vigente",
    "Poland": "https://meteo.imgw.pl/",
    "South Korea": "https://www.weather.go.kr/eng/w/index.do",
    "Spain": "https://www.aemet.es/en/eltiempo/prediccion/avisos",
    "Taiwan": "https://www.cwa.gov.tw/V8/E/W/Warning/Warning.html",
    "Thailand": "https://www.tmd.go.th/en/warning-and-events/warning-storm",
    "United Kingdom": "https://www.metoffice.gov.uk/weather/warnings-and-advice/uk-warnings",
    "United States": "https://www.weather.gov/",
}

WIKIPEDIA_TITLES = {
    "Antwerp": "Antwerp",
    "Atlanta": "Atlanta",
    "Bangkok": "Bangkok",
    "Barcelona": "Barcelona",
    "Bengaluru": "Bangalore",
    "Bordeaux": "Bordeaux",
    "Dallas-Fort Worth": "Dallas%E2%80%93Fort_Worth_metroplex",
    "Edinburgh": "Edinburgh",
    "Hamburg": "Hamburg",
    "Jakarta": "Jakarta",
    "Kuala Lumpur": "Kuala_Lumpur",
    "Lima": "Lima",
    "Melbourne": "Melbourne",
    "Mumbai": "Mumbai",
    "New Delhi": "Delhi",
    "New York City": "New_York_City",
    "Puebla": "Puebla_(city)",
    "San Francisco": "San_Francisco",
    "Santiago": "Santiago",
    "São Paulo": "São_Paulo",
    "Seoul": "Seoul",
    "Sendai Miyagi": "Sendai",
    "Taipei": "Taipei",
    "Tokyo": "Tokyo",
    "Vancouver": "Vancouver",
    "Warsaw": "Warsaw",
}

OPEN_METEO_SOURCES = [
    ("best_match", "Open-Meteo Best Match", "https://api.open-meteo.com/v1/forecast"),
    ("ecmwf", "ECMWF (European Centre)", "https://api.open-meteo.com/v1/ecmwf"),
    ("gfs", "GFS (US Global Forecast System)", "https://api.open-meteo.com/v1/gfs"),
]


@dataclass
class EventRecord:
    event_id: str
    event_name: str
    city_label: str
    country: str
    latitude: float
    longitude: float
    event_date: str
    timezone: str
    start_local: str
    end_local: str
    region: str
    official_warning_url: str
    manual_note: str

    @property
    def display_name(self) -> str:
        return self.city_label


def ensure_data_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    if not STATE_JSON.exists():
        STATE_JSON.write_text(json.dumps({"last_updated": None, "events": {}}, indent=2), encoding="utf-8")


def fetch_json(url: str, headers: Optional[Dict[str, str]] = None, timeout: int = 30) -> Any:
    request_headers = {"User-Agent": USER_AGENT}
    if headers:
        request_headers.update(headers)
    req = Request(url, headers=request_headers)
    with urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def load_events() -> List[EventRecord]:
    rows: List[EventRecord] = []
    with EVENTS_CSV.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            event_id = slugify(f"{row['event_name']}-{row['event_date']}-{row['city_label']}")
            rows.append(
                EventRecord(
                    event_id=event_id,
                    event_name=row["event_name"],
                    city_label=row["city_label"],
                    country=row["country"],
                    latitude=float(row["latitude"]),
                    longitude=float(row["longitude"]),
                    event_date=row["event_date"],
                    timezone=row["timezone"],
                    start_local=row["start_local"],
                    end_local=row["end_local"],
                    region=row["region"],
                    official_warning_url=row.get("official_warning_url") or COUNTRY_WARNING_URLS.get(row["country"], ""),
                    manual_note=row.get("manual_note", ""),
                )
            )
    return rows


def load_state() -> Dict[str, Any]:
    ensure_data_files()
    with STATE_JSON.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def save_state(state: Dict[str, Any]) -> None:
    ensure_data_files()
    with STATE_JSON.open("w", encoding="utf-8") as handle:
        json.dump(state, handle, indent=2, ensure_ascii=False)


def slugify(text: str) -> str:
    lowered = text.lower()
    cleaned = []
    for char in lowered:
        if char.isalnum():
            cleaned.append(char)
        elif char in {" ", "-", "_", "/"}:
            cleaned.append("-")
    return "-".join(filter(None, "".join(cleaned).split("-")))


def iso_to_datetime(value: str, tz_name: str) -> datetime:
    if value.endswith("Z"):
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt.astimezone(ZoneInfo(tz_name))
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=ZoneInfo(tz_name))
    else:
        dt = datetime.fromisoformat(value)
        return dt.astimezone(ZoneInfo(tz_name))


def parse_local_datetime(event_date: str, local_time: str, tz_name: str) -> datetime:
    hours, minutes = [int(part) for part in local_time.split(":")]
    return datetime.combine(date.fromisoformat(event_date), time(hours, minutes), tzinfo=ZoneInfo(tz_name))


def risk_from_value(value: int) -> str:
    for label, score in RISK_ORDER.items():
        if score == value:
            return label
    return "green"


def max_risk(*levels: str) -> str:
    return max(levels, key=lambda level: RISK_ORDER.get(level, 0))


def score_heat(max_temp: Optional[float], max_feels_like: Optional[float]) -> str:
    temp = max_temp or 0
    feels_like = max_feels_like or temp
    if temp >= 39 or feels_like >= 42:
        return "red"
    if temp >= 35 or feels_like >= 38:
        return "orange"
    if temp >= 31 or feels_like >= 34:
        return "yellow"
    return "green"


def score_rain_storm(precip_prob: Optional[float], max_gust: Optional[float], weather_codes: List[int]) -> str:
    precip = precip_prob or 0
    gust = max_gust or 0
    code_set = set(weather_codes)
    thunder = bool(code_set.intersection({95, 96, 99}))
    heavy_rain = bool(code_set.intersection({65, 67, 82, 86}))
    if thunder and (precip >= 70 or gust >= 45):
        return "red"
    if thunder or gust >= 40 or precip >= 70 or heavy_rain:
        return "orange"
    if precip >= 45 or gust >= 28 or bool(code_set.intersection({61, 63, 80, 81})):
        return "yellow"
    return "green"


def label_for_code(code: Optional[int]) -> str:
    if code is None:
        return "Unknown"
    return WEATHER_CODES.get(code, f"Code {code}")


def icon_for_code(code: Optional[int]) -> str:
    if code is None:
        return "🌤️"
    return WEATHER_ICONS.get(code, "🌤️")


def summarize_event_window(hourly: Dict[str, List[Any]], event: EventRecord) -> Dict[str, Any]:
    start_dt = parse_local_datetime(event.event_date, event.start_local, event.timezone)
    end_dt = parse_local_datetime(event.event_date, event.end_local, event.timezone)
    monitor_start_dt = parse_local_datetime(event.event_date, "08:00", event.timezone)
    monitor_end_dt = parse_local_datetime(event.event_date, "20:00", event.timezone)
    timestamps = hourly.get("time", [])
    indices = []
    monitor_indices = []
    localized_times: Dict[int, datetime] = {}
    for idx, value in enumerate(timestamps):
        local_dt = iso_to_datetime(value, event.timezone)
        localized_times[idx] = local_dt
        if start_dt <= local_dt <= end_dt:
            indices.append(idx)
        if monitor_start_dt <= local_dt <= monitor_end_dt:
            monitor_indices.append(idx)

    def pick_from(indexes: List[int], key: str) -> List[Any]:
        values = hourly.get(key, [])
        return [values[i] for i in indexes if i < len(values)]

    hourly_points = []
    for idx in monitor_indices:
        hourly_points.append(
            {
                "time_local": localized_times[idx].strftime("%H:%M"),
                "temperature_c": safe_list_value(hourly.get("temperature_2m", []), idx),
                "feels_like_c": safe_list_value(hourly.get("apparent_temperature", []), idx),
                "precip_probability": safe_list_value(hourly.get("precipitation_probability", []), idx),
                "wind_gust_kph": safe_list_value(hourly.get("wind_gusts_10m", []), idx),
                "condition": label_for_code(safe_list_value(hourly.get("weather_code", []), idx)),
                "condition_icon": icon_for_code(safe_list_value(hourly.get("weather_code", []), idx)),
            }
        )

    if not indices:
        return {
            "start_local": start_dt.isoformat(),
            "end_local": end_dt.isoformat(),
            "monitor_start_local": monitor_start_dt.isoformat(),
            "monitor_end_local": monitor_end_dt.isoformat(),
            "max_temp_c": None,
            "max_feels_like_c": None,
            "max_precip_probability": None,
            "max_wind_gust_kph": None,
            "primary_condition": "Unavailable",
            "primary_condition_icon": "❔",
            "weather_codes": [],
            "hourly_points": hourly_points,
        }

    temps = [value for value in pick_from(indices, "temperature_2m") if value is not None]
    feels = [value for value in pick_from(indices, "apparent_temperature") if value is not None]
    precip = [value for value in pick_from(indices, "precipitation_probability") if value is not None]
    gusts = [value for value in pick_from(indices, "wind_gusts_10m") if value is not None]
    codes = [int(value) for value in pick_from(indices, "weather_code") if value is not None]

    primary_code = max(set(codes), key=codes.count) if codes else None
    return {
        "start_local": start_dt.isoformat(),
        "end_local": end_dt.isoformat(),
        "monitor_start_local": monitor_start_dt.isoformat(),
        "monitor_end_local": monitor_end_dt.isoformat(),
        "max_temp_c": round(max(temps), 1) if temps else None,
        "max_feels_like_c": round(max(feels), 1) if feels else None,
        "max_precip_probability": round(max(precip), 1) if precip else None,
        "max_wind_gust_kph": round(max(gusts), 1) if gusts else None,
        "primary_condition": label_for_code(primary_code),
        "primary_condition_icon": icon_for_code(primary_code),
        "weather_codes": codes,
        "hourly_points": hourly_points,
    }


def summarize_daily(daily: Dict[str, List[Any]], event: EventRecord) -> List[Dict[str, Any]]:
    days: List[Dict[str, Any]] = []
    dates = daily.get("time", [])
    for idx, value in enumerate(dates):
        day_date = value
        code = safe_list_value(daily.get("weather_code", []), idx)
        high = safe_list_value(daily.get("temperature_2m_max", []), idx)
        low = safe_list_value(daily.get("temperature_2m_min", []), idx)
        rain = safe_list_value(daily.get("precipitation_probability_max", []), idx)
        apparent_max = safe_list_value(daily.get("apparent_temperature_max", []), idx)
        wind = safe_list_value(daily.get("wind_gusts_10m_max", []), idx)
        heat_risk = score_heat(high, apparent_max)
        rain_risk = score_rain_storm(rain, wind, [int(code)] if code is not None else [])
        total_risk = max_risk(heat_risk, rain_risk)
        days.append(
            {
                "date": day_date,
                "label": datetime.fromisoformat(day_date).strftime("%b %d"),
                "high_c": round(high, 1) if high is not None else None,
                "low_c": round(low, 1) if low is not None else None,
                "max_precip_probability": round(rain, 1) if rain is not None else None,
                "max_wind_gust_kph": round(wind, 1) if wind is not None else None,
                "condition": label_for_code(code),
                "condition_icon": icon_for_code(code),
                "risk": total_risk,
                "is_event_day": day_date == event.event_date,
                "is_day_before_event": (
                    datetime.fromisoformat(day_date).date()
                    == date.fromisoformat(event.event_date).fromordinal(date.fromisoformat(event.event_date).toordinal() - 1)
                ),
            }
        )
    return days


def safe_list_value(values: List[Any], idx: int) -> Optional[float]:
    if idx >= len(values):
        return None
    value = values[idx]
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def score_official_warning(level: Optional[str]) -> str:
    normalized = (level or "").lower()
    if normalized in {"red", "severe", "extreme"}:
        return "red"
    if normalized in {"orange", "warning"}:
        return "orange"
    if normalized in {"yellow", "watch", "advisory"}:
        return "yellow"
    return "green"


def assess_source(source_name: str, payload: Dict[str, Any], event: EventRecord) -> Dict[str, Any]:
    daily_summary = summarize_daily(payload.get("daily", {}), event)
    event_window = summarize_event_window(payload.get("hourly", {}), event)
    heat_risk = score_heat(event_window["max_temp_c"], event_window["max_feels_like_c"])
    rain_risk = score_rain_storm(
        event_window["max_precip_probability"],
        event_window["max_wind_gust_kph"],
        event_window["weather_codes"],
    )
    overall_risk = max_risk(heat_risk, rain_risk)
    return {
        "source_name": source_name,
        "daily": daily_summary,
        "event_window": event_window,
        "heat_risk": heat_risk,
        "rain_storm_risk": rain_risk,
        "derived_risk": overall_risk,
    }


def fetch_open_meteo_source(event: EventRecord, source: tuple[str, str, str]) -> Dict[str, Any]:
    _, _, endpoint = source
    params = {
        "latitude": event.latitude,
        "longitude": event.longitude,
        "timezone": event.timezone,
        "forecast_days": 16,
        "hourly": ",".join(
            [
                "temperature_2m",
                "apparent_temperature",
                "precipitation_probability",
                "weather_code",
                "wind_gusts_10m",
            ]
        ),
        "daily": ",".join(
            [
                "weather_code",
                "temperature_2m_max",
                "temperature_2m_min",
                "apparent_temperature_max",
                "precipitation_probability_max",
                "wind_gusts_10m_max",
            ]
        ),
        "wind_speed_unit": "kmh",
    }
    query = "&".join(f"{key}={quote(str(value), safe=',:/')}" for key, value in params.items())
    return fetch_json(f"{endpoint}?{query}")


def fetch_nws_alerts(event: EventRecord) -> Dict[str, Any]:
    if event.country != "United States":
        return {
            "source": "Official authority link",
            "status": "link-only",
            "level": None,
            "title": None,
            "url": event.official_warning_url,
            "items": [],
        }

    url = (
        "https://api.weather.gov/alerts/active"
        f"?point={event.latitude},{event.longitude}"
    )
    try:
        payload = fetch_json(url, headers={"Accept": "application/geo+json"}, timeout=20)
    except (HTTPError, URLError, TimeoutError):
        return {
            "source": "NWS",
            "status": "unavailable",
            "level": None,
            "title": None,
            "url": event.official_warning_url,
            "items": [],
        }

    features = payload.get("features", [])
    if not features:
        return {
            "source": "NWS",
            "status": "clear",
            "level": None,
            "title": None,
            "url": event.official_warning_url,
            "items": [],
        }

    items = []
    top_level = "green"
    top_title = None
    top_url = event.official_warning_url
    for feature in features:
        props = feature.get("properties", {})
        severity = (props.get("severity") or "").lower()
        certainty = (props.get("certainty") or "").lower()
        event_name = props.get("event") or "Weather alert"
        link = props.get("@id") or event.official_warning_url
        if severity in {"extreme"}:
            level = "red"
        elif severity in {"severe"}:
            level = "orange"
        elif severity in {"moderate", "minor"} or certainty in {"likely", "possible"}:
            level = "yellow"
        else:
            level = "yellow"
        if RISK_ORDER[level] > RISK_ORDER[top_level]:
            top_level = level
            top_title = event_name
            top_url = link
        items.append(
            {
                "title": event_name,
                "severity": severity.title() if severity else "Unknown",
                "certainty": certainty.title() if certainty else "Unknown",
                "url": link,
                "headline": props.get("headline"),
                "level": level,
            }
        )

    return {
        "source": "NWS",
        "status": "active",
        "level": top_level if top_level != "green" else "yellow",
        "title": top_title or items[0]["title"],
        "url": top_url,
        "items": items,
    }


def compute_consensus(source_records: List[Dict[str, Any]], official_warning: Dict[str, Any], previous: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    heat_risk = max((record["heat_risk"] for record in source_records), key=lambda x: RISK_ORDER[x])
    rain_risk = max((record["rain_storm_risk"] for record in source_records), key=lambda x: RISK_ORDER[x])
    forecast_risk = max((record["derived_risk"] for record in source_records), key=lambda x: RISK_ORDER[x])
    warning_risk = score_official_warning(official_warning.get("level"))
    consensus_risk = max_risk(forecast_risk, warning_risk)

    event_day_highs = [
        day["high_c"]
        for record in source_records
        for day in record["daily"]
        if day["is_event_day"] and day["high_c"] is not None
    ]
    event_day_rains = [
        day["max_precip_probability"]
        for record in source_records
        for day in record["daily"]
        if day["is_event_day"] and day["max_precip_probability"] is not None
    ]

    temp_spread = round(max(event_day_highs) - min(event_day_highs), 1) if len(event_day_highs) >= 2 else 0
    rain_spread = round(max(event_day_rains) - min(event_day_rains), 1) if len(event_day_rains) >= 2 else 0
    risk_levels = [RISK_ORDER[record["derived_risk"]] for record in source_records]
    disagreement = (max(risk_levels) - min(risk_levels) >= 2) or temp_spread >= 4 or rain_spread >= 25
    disagreement_reason = describe_disagreement(risk_levels, temp_spread, rain_spread)

    previous_risk = previous.get("consensus_risk") if previous else None
    delta = describe_delta(previous, consensus_risk, heat_risk, rain_risk, official_warning)
    return {
        "consensus_risk": consensus_risk,
        "consensus_reason": describe_consensus(consensus_risk, heat_risk, rain_risk, official_warning),
        "heat_risk": heat_risk,
        "rain_storm_risk": rain_risk,
        "official_warning_level": official_warning.get("level"),
        "official_warning_title": official_warning.get("title"),
        "official_warning_url": official_warning.get("url"),
        "source_agreement_level": "disagree" if disagreement else "aligned",
        "source_disagreement": disagreement,
        "source_disagreement_reason": disagreement_reason,
        "temp_spread_c": temp_spread,
        "rain_spread": rain_spread,
        "delta_since_last_refresh": delta,
        "previous_consensus_risk": previous_risk,
    }


def describe_consensus(consensus: str, heat: str, rain: str, official_warning: Dict[str, Any]) -> str:
    reasons = [
        f"Heat risk is {RISK_LABELS[heat]}",
        f"rain/storm risk is {RISK_LABELS[rain]}",
    ]
    if official_warning.get("level"):
        reasons.append(f"official warning signal is {RISK_LABELS[score_official_warning(official_warning.get('level'))]}")
    return f"Overall risk is {RISK_LABELS[consensus]} because " + ", ".join(reasons) + "."


def describe_disagreement(risk_levels: List[int], temp_spread: float, rain_spread: float) -> str:
    reasons = []
    if risk_levels and max(risk_levels) - min(risk_levels) >= 2:
        reasons.append("forecast sources differ by two or more risk levels")
    if temp_spread >= 4:
        reasons.append(f"event-day temperatures differ by {temp_spread}C")
    if rain_spread >= 25:
        reasons.append(f"rain probability differs by {rain_spread}%")
    return "; ".join(reasons) if reasons else "Sources are broadly aligned."


def describe_delta(previous: Optional[Dict[str, Any]], consensus: str, heat: str, rain: str, warning: Dict[str, Any]) -> str:
    if not previous:
        return "Initial forecast snapshot"

    changes: List[str] = []
    previous_consensus = previous.get("consensus_risk")
    if previous_consensus and previous_consensus != consensus:
        direction = "up" if RISK_ORDER[consensus] > RISK_ORDER[previous_consensus] else "down"
        changes.append(f"Risk {direction} to {RISK_LABELS[consensus]}")

    previous_warning = previous.get("official_warning_level")
    current_warning = warning.get("level")
    if previous_warning != current_warning:
        if current_warning:
            changes.append("Official warning added")
        elif previous_warning:
            changes.append("Official warning cleared")

    if previous.get("heat_risk") != heat:
        changes.append("Heat changed")
    if previous.get("rain_storm_risk") != rain:
        changes.append("Rain/storm changed")

    return " • ".join(changes) if changes else "No major change"


def build_city_image_url(event: EventRecord) -> str:
    title = WIKIPEDIA_TITLES.get(event.city_label, event.city_label.replace(" ", "_"))
    summary_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{quote(title)}"
    try:
        payload = fetch_json(summary_url, timeout=15)
        return payload.get("thumbnail", {}).get("source") or payload.get("originalimage", {}).get("source") or ""
    except Exception:
        return ""


def refresh_dashboard(force: bool = False) -> Dict[str, Any]:
    state = load_state()
    last_updated = state.get("last_updated")
    if last_updated and not force:
        try:
            last_dt = datetime.fromisoformat(last_updated)
            if (datetime.now(timezone.utc) - last_dt).total_seconds() < REFRESH_COOLDOWN_SECONDS:
                return state
        except ValueError:
            pass

    events = load_events()
    previous_events = state.get("events", {})
    event_payloads: Dict[str, Any] = {}
    weather_cache: Dict[str, Dict[str, Any]] = {}
    warning_cache: Dict[str, Dict[str, Any]] = {}
    image_cache: Dict[str, str] = {}

    for event in events:
        previous = previous_events.get(event.event_id)
        source_records = []
        for source in OPEN_METEO_SOURCES:
            source_id, source_name, _ = source
            cache_key = f"{source_id}:{event.latitude}:{event.longitude}:{event.timezone}"
            payload = weather_cache.get(cache_key)
            if payload is None:
                try:
                    payload = fetch_open_meteo_source(event, source)
                except Exception as exc:
                    payload = {"error": str(exc)}
                weather_cache[cache_key] = payload
            if "error" in payload:
                continue
            source_records.append(
                {
                    "source_id": source_id,
                    **assess_source(source_name, payload, event),
                }
            )

        if not source_records and previous:
            event_payloads[event.event_id] = previous
            continue

        if not source_records:
            source_records.append(
                {
                    "source_id": "unavailable",
                    "source_name": "Forecast unavailable",
                    "daily": [],
                    "event_window": {
                        "start_local": parse_local_datetime(event.event_date, event.start_local, event.timezone).isoformat(),
                        "end_local": parse_local_datetime(event.event_date, event.end_local, event.timezone).isoformat(),
                        "max_temp_c": None,
                        "max_feels_like_c": None,
                        "max_precip_probability": None,
                        "max_wind_gust_kph": None,
                        "primary_condition": "Unavailable",
                        "primary_condition_icon": "❔",
                        "weather_codes": [],
                    },
                    "heat_risk": "green",
                    "rain_storm_risk": "green",
                    "derived_risk": "green",
                }
            )

        location_key = f"{event.country}:{event.latitude}:{event.longitude}"
        official_warning = warning_cache.get(location_key)
        if official_warning is None:
            official_warning = fetch_nws_alerts(event)
            warning_cache[location_key] = official_warning

        consensus = compute_consensus(source_records, official_warning, previous)
        image_url = image_cache.get(event.city_label)
        if image_url is None:
            image_url = build_city_image_url(event)
            image_cache[event.city_label] = image_url
        event_payloads[event.event_id] = {
            "event_id": event.event_id,
            "event_name": event.event_name,
            "city_label": event.city_label,
            "country": event.country,
            "region": event.region,
            "event_date": event.event_date,
            "timezone": event.timezone,
            "start_local": event.start_local,
            "end_local": event.end_local,
            "official_warning_url": event.official_warning_url,
            "manual_note": event.manual_note,
            "coordinates": {"latitude": event.latitude, "longitude": event.longitude},
            "city_image": {"image_url": image_url},
            "sources": source_records,
            "official_warning": official_warning,
            **consensus,
        }

    next_state = {
        "last_updated": datetime.now(timezone.utc).isoformat(),
        "events": event_payloads,
    }
    save_state(next_state)
    return next_state


def build_dashboard_payload(state: Dict[str, Any]) -> Dict[str, Any]:
    events = list(state.get("events", {}).values())
    sorted_events = sorted(events, key=lambda item: (item["event_date"], -RISK_ORDER[item["consensus_risk"]], item["city_label"]))
    counts = {risk: 0 for risk in RISK_ORDER}
    warning_count = 0
    disagreement_count = 0
    changes = []
    for event in sorted_events:
        counts[event["consensus_risk"]] += 1
        if event.get("official_warning_level"):
            warning_count += 1
        if event.get("source_disagreement"):
            disagreement_count += 1
        delta = event.get("delta_since_last_refresh")
        if delta and delta not in {"No major change", "Initial forecast snapshot"}:
            changes.append({"event_id": event["event_id"], "city_label": event["city_label"], "delta": delta})

    return {
        "title": "Community Celebrations Weather Tracker v1.",
        "last_updated": state.get("last_updated"),
        "events": sorted_events,
        "summary": {
            "counts": counts,
            "official_warning_count": warning_count,
            "source_disagreement_count": disagreement_count,
            "biggest_changes": changes[:8],
        },
    }


class WeatherTrackerHandler(BaseHTTPRequestHandler):
    server_version = "CommunityCelebrationsWeatherTracker/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), format % args))

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/":
            return self.serve_static("index.html", "text/html; charset=utf-8")
        if parsed.path.startswith("/static/"):
            return self.serve_static(parsed.path.replace("/static/", "", 1))
        if parsed.path == "/api/events":
            return self.respond_json({"events": [event.__dict__ for event in load_events()]})
        if parsed.path == "/api/dashboard":
            state = load_state()
            if not state.get("events"):
                state = refresh_dashboard(force=True)
            return self.respond_json(build_dashboard_payload(state))
        if parsed.path.startswith("/api/event/"):
            event_id = parsed.path.rsplit("/", 1)[-1]
            state = load_state()
            event = state.get("events", {}).get(event_id)
            if not event:
                return self.respond_error("Event not found", HTTPStatus.NOT_FOUND)
            return self.respond_json(event)
        return self.respond_error("Not found", HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/refresh":
            query = parse_qs(parsed.query)
            force = query.get("force", ["false"])[0].lower() == "true"
            try:
                state = refresh_dashboard(force=force)
            except Exception as exc:  # pragma: no cover - surfaced to UI
                return self.respond_json({"error": str(exc)}, HTTPStatus.BAD_GATEWAY)
            return self.respond_json(build_dashboard_payload(state))
        return self.respond_error("Not found", HTTPStatus.NOT_FOUND)

    def serve_static(self, relative_path: str, content_type: Optional[str] = None) -> None:
        safe_path = (STATIC_DIR / relative_path).resolve()
        if not str(safe_path).startswith(str(STATIC_DIR.resolve())) or not safe_path.exists():
            return self.respond_error("Static asset not found", HTTPStatus.NOT_FOUND)
        content = safe_path.read_bytes()
        ctype = content_type or guess_content_type(safe_path.suffix)
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def respond_json(self, payload: Any, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def respond_error(self, message: str, status: HTTPStatus) -> None:
        self.respond_json({"error": message}, status=status)


def guess_content_type(suffix: str) -> str:
    return {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }.get(suffix, "application/octet-stream")


def main() -> None:
    ensure_data_files()
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    server = ThreadingHTTPServer((host, port), WeatherTrackerHandler)
    print(f"Community Celebrations Weather Tracker v1. running on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
