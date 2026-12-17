"""Turns stored records into daily tables, averages, associations, baselines and supportive guidance.

Everything here is descriptive. Associations are reported as possible patterns, never as causes,
and nothing here produces a diagnosis."""
import math
from collections import defaultdict
from datetime import date, timedelta
from statistics import mean

from sqlalchemy import select
from sqlalchemy.orm import Session

from .catalog import ACTIVITY, MENTAL
from .models import ActivityRecord, ConnectedApp, ImportedAppData, MentalRecord

DAILY_KEYS = list(MENTAL) + list(ACTIVITY)


def daily_table(db: Session, user_id: int, start: date, end: date) -> dict[date, dict]:
    """date -> {category: value}. Screen time falls back to the sum of imported app minutes."""
    table: dict[date, dict] = defaultdict(dict)
    for model in (MentalRecord, ActivityRecord):
        rows = db.execute(select(model.record_date, model.category, model.value).where(
            model.user_id == user_id, model.record_date >= start, model.record_date <= end))
        for d, cat, val in rows:
            table[d][cat] = val
    imported = defaultdict(lambda: {"usage_minutes": 0.0, "sessions": 0.0, "n": 0})
    rows = db.execute(select(ImportedAppData.record_date, ImportedAppData.category, ImportedAppData.value).where(
        ImportedAppData.user_id == user_id, ImportedAppData.record_date >= start, ImportedAppData.record_date <= end))
    for d, cat, val in rows:
        if cat in ("usage_minutes", "sessions"):
            imported[d][cat] += val
            imported[d]["n"] += 1
    for d, agg in imported.items():
        table[d]["imported_usage_minutes"] = agg["usage_minutes"]
        table[d]["imported_sessions"] = agg["sessions"]
        table[d].setdefault("screen_minutes", agg["usage_minutes"])   # fallback only; a typed value wins
    return dict(table)


def avg(values) -> float | None:
    vals = [v for v in values if v is not None]
    return round(mean(vals), 2) if vals else None


def column(table: dict, key: str, start: date, end: date) -> list[float]:
    out, d = [], start
    while d <= end:
        v = table.get(d, {}).get(key)
        if v is not None:
            out.append(v)
        d += timedelta(days=1)
    return out


def window_mean(table: dict, key: str, end: date, days: int, offset: int = 0) -> float | None:
    """Mean of `key` over the `days` days ending `offset` days before `end`."""
    last = end - timedelta(days=offset)
    return avg(column(table, key, last - timedelta(days=days - 1), last))


def weekly_averages(table: dict, key: str, end: date, weeks: int = 12) -> list[dict]:
    monday = end - timedelta(days=end.weekday())
    out = []
    for i in range(weeks - 1, -1, -1):
        start = monday - timedelta(weeks=i)
        vals = column(table, key, start, min(start + timedelta(days=6), end))
        out.append({"start": start.isoformat(), "avg": avg(vals), "n": len(vals)})
    return out


def monthly_averages(table: dict, key: str, end: date, months: int = 6) -> list[dict]:
    out = []
    y, m = end.year, end.month
    spans = []
    for _ in range(months):
        spans.append((y, m))
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    for y, m in reversed(spans):
        vals = [v[key] for d, v in table.items() if d.year == y and d.month == m and key in v]
        out.append({"month": f"{y}-{m:02d}", "avg": avg(vals), "n": len(vals)})
    return out


def pearson(xs: list[float], ys: list[float]) -> float | None:
    n = len(xs)
    if n < 8:
        return None
    mx, my = mean(xs), mean(ys)
    sx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    sy = math.sqrt(sum((y - my) ** 2 for y in ys))
    if sx == 0 or sy == 0:
        return None
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (sx * sy)


def strength(r: float | None) -> str:
    if r is None:
        return "not enough data yet"
    a = abs(r)
    word = "very weak" if a < 0.2 else "weak" if a < 0.4 else "moderate" if a < 0.6 else "fairly strong" if a < 0.8 else "strong"
    return f"{word} {'positive' if r > 0 else 'negative'}"


RELATIONSHIPS = [
    ("sleep_hours", "Sleep (hours)"),
    ("screen_minutes", "Screen time (minutes)"),
    ("work_pressure", "Study or work pressure (1 to 5)"),
    ("exercise_minutes", "Exercise (minutes)"),
]


def relationships(table: dict, start: date, end: date) -> list[dict]:
    out = []
    for key, label in RELATIONSHIPS:
        pts = []
        d = start
        while d <= end:
            row = table.get(d, {})
            if "overall_score" in row and key in row:
                pts.append((row[key], row["overall_score"]))
            d += timedelta(days=1)
        item = {"key": key, "label": label, "n": len(pts), "r": None, "strength": strength(None),
                "points": [{"x": x, "y": y} for x, y in pts], "text": "Not enough days yet. Keep recording; about 8 days are needed."}
        if len(pts) >= 8:
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            r = pearson(xs, ys)
            item["r"] = None if r is None else round(r, 2)
            item["strength"] = strength(r)
            cut = sorted(xs)[len(xs) // 2]
            hi = [y for x, y in pts if x > cut]
            lo = [y for x, y in pts if x <= cut]
            if hi and lo and r is not None:
                item["text"] = (
                    f"On days with more {label.split(' (')[0].lower()} (above {cut:g}) your score averaged "
                    f"{mean(hi):.1f}, against {mean(lo):.1f} on other days. This is a {item['strength']} association "
                    f"in {len(pts)} days of your own data, not proof that one causes the other."
                )
            else:
                item["text"] = "Your values barely vary, so no pattern can be shown yet."
        out.append(item)
    return out


def baseline_change(table: dict, end: date) -> dict:
    """Last 14 days against everything before them (your own baseline)."""
    recent = column(table, "overall_score", end - timedelta(days=13), end)
    first = min((d for d, v in table.items() if "overall_score" in v), default=None)
    prior = column(table, "overall_score", first, end - timedelta(days=14)) if first else []
    res = {"recent_avg": avg(recent), "recent_n": len(recent), "baseline_avg": avg(prior), "baseline_n": len(prior),
           "change": None, "message": "Record at least 5 recent days and 14 earlier days to see how this period compares with your usual."}
    if len(recent) >= 5 and len(prior) >= 14:
        res["change"] = round(mean(recent) - mean(prior), 2)
        c = res["change"]
        if abs(c) < 0.5:
            res["message"] = "The last two weeks are close to your usual level."
        elif c > 0:
            res["message"] = f"The last two weeks are about {c:.1f} points higher than your usual level."
        else:
            res["message"] = f"The last two weeks are about {abs(c):.1f} points lower than your usual level."
    return res


SUPPORT_TEXT = (
    "Your recent entries look lower or heavier than usual. This app cannot tell you what that means, and it is not a "
    "diagnosis. If it has lasted a while or feels hard to carry, please consider talking to a qualified professional "
    "such as a counsellor or doctor, or to someone you trust. If you ever feel unsafe, contact your local emergency number."
)


def guidance(table: dict, end: date) -> list[dict]:
    notes = []
    recent7 = column(table, "overall_score", end - timedelta(days=6), end)
    if not recent7:
        return [{"level": "info", "message": "Add a daily check-in to start seeing your own patterns."}]
    base = baseline_change(table, end)
    low = len(recent7) >= 4 and mean(recent7) <= 3.5
    drop = base["change"] is not None and base["change"] <= -1.5
    tense = 0
    for i in range(7):
        row = table.get(end - timedelta(days=i), {})
        if row.get("stress", 0) >= 4 and row.get("anxiety", 0) >= 4:
            tense += 1
    if low or drop or tense >= 4:
        notes.append({"level": "support", "message": SUPPORT_TEXT})
    else:
        notes.append({"level": "info", "message": "Nothing in your recent entries stands out. Keep checking in so the trends stay reliable."})
    return notes


def streak(table: dict, end: date) -> int:
    n, d = 0, end
    if "overall_score" not in table.get(d, {}):
        d -= timedelta(days=1)   # today may simply not be done yet
    while "overall_score" in table.get(d, {}):
        n += 1
        d -= timedelta(days=1)
    return n


def missing_days(table: dict, end: date, days: int = 14) -> list[str]:
    out = []
    for i in range(1, days + 1):
        d = end - timedelta(days=i)
        if "overall_score" not in table.get(d, {}):
            out.append(d.isoformat())
    return out


def app_usage(db: Session, user_id: int, end: date, days: int = 7) -> list[dict]:
    start = end - timedelta(days=days - 1)
    out = []
    for c in db.scalars(select(ConnectedApp).where(ConnectedApp.user_id == user_id, ConnectedApp.status != "disconnected")):
        rows = db.execute(select(ImportedAppData.category, ImportedAppData.value, ImportedAppData.record_date).where(
            ImportedAppData.connection_id == c.id, ImportedAppData.record_date >= start, ImportedAppData.record_date <= end)).all()
        minutes = sum(v for k, v, _ in rows if k == "usage_minutes")
        sessions = sum(v for k, v, _ in rows if k == "sessions")
        out.append({"id": c.id, "provider": c.provider, "status": c.status, "minutes": round(minutes), "sessions": round(sessions),
                    "days_with_data": len({d for k, _, d in rows if k == "usage_minutes"})})
    return out

