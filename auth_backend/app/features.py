"""Single source of truth for feature handling. Import this from your training script/notebook
too, so training and serving can never disagree about countries or column order."""
import pandas as pd

# Copied from the notebook (top 10 of value_counts, including the literal "Other" bucket).
TOP_COUNTRIES = ["Other", "India", "USA", "Canada", "Australia", "UK", "Germany", "Mexico", "Turkey", "France"]
_CANON = {c.lower(): c for c in TOP_COUNTRIES}

# Exactly the 12 columns the saved pipeline was fitted on.
FEATURE_COLUMNS = [
    "Study_Hours", "Age", "Avg_Daily_Usage_Hours", "Daily_Unlocks", "Physical_Activity_Hours",
    "Sleep_Hours_Per_Night", "Stress_Level", "Gender", "Academic_Level", "Most_Used_Platform",
    "Purpose_Of_Use", "Grouped_country",
]


_ALIASES = {"united states": "usa", "united kingdom": "uk", "turkiye": "turkey"}


def group_country(country: str) -> str:
    """Case-insensitive on purpose: the notebook matched exactly, so 'usa' used to become 'Other'."""
    key = country.strip().lower()
    return _CANON.get(_ALIASES.get(key, key), "Other")


def to_frame(d: dict) -> pd.DataFrame:
    row = {
        "Study_Hours": d["study_hours"],
        "Age": d["age"],
        "Avg_Daily_Usage_Hours": d["avg_daily_usage_hours"],
        "Daily_Unlocks": d["daily_unlocks"],
        "Physical_Activity_Hours": d["physical_activity_hours"],
        "Sleep_Hours_Per_Night": d["sleep_hours_per_night"],
        "Stress_Level": d["stress_level"],
        "Gender": d["gender"],
        "Academic_Level": d["academic_level"],
        "Most_Used_Platform": d["most_used_platform"],
        "Purpose_Of_Use": d["purpose_of_use"],
        "Grouped_country": group_country(d["country"]),
    }
    return pd.DataFrame([row], columns=FEATURE_COLUMNS)
