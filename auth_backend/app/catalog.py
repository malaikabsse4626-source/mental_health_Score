"""What can be recorded. One place, used by validation, analytics and the frontend."""

# category -> (min, max, label, low-end meaning, high-end meaning)
MENTAL = {
    "overall_score":      (1, 10, "Overall mental-health score", "very low", "very good"),
    "mood":               (1, 5, "Mood", "very low", "very good"),
    "stress":             (1, 5, "Stress", "calm", "very stressed"),
    "anxiety":            (1, 5, "Anxiety", "none", "very high"),
    "energy":             (1, 5, "Energy", "drained", "energised"),
    "sleep_quality":      (1, 5, "Sleep quality", "poor", "great"),
    "work_pressure":      (1, 5, "Study or work pressure", "light", "heavy"),
    "social_interaction": (1, 5, "Social interaction", "none", "plenty"),
    "physical_activity":  (1, 5, "Physical activity", "none", "very active"),
}

# category -> (min, max, label, unit)
ACTIVITY = {
    "study_minutes":         (0, 1440, "Study time", "min"),
    "work_minutes":          (0, 1440, "Work time", "min"),
    "exercise_minutes":      (0, 1440, "Exercise", "min"),
    "sleep_hours":           (0, 24, "Sleep", "h"),
    "screen_minutes":        (0, 1440, "Screen time", "min"),
    "social_minutes":        (0, 1440, "Social interaction", "min"),
    "entertainment_minutes": (0, 1440, "Entertainment", "min"),
    "break_minutes":         (0, 1440, "Breaks", "min"),
    "other_minutes":         (0, 1440, "Other activities", "min"),
}

# category -> (min, max, label, unit)
IMPORTED = {
    "usage_minutes": (0, 1440, "Time in app", "min"),
    "sessions":      (0, 5000, "Sessions opened", "count"),
    "peak_hour":     (0, 23, "Busiest hour of the day", "hour"),
}

KINDS = {"mental": MENTAL, "activity": ACTIVITY, "imported": IMPORTED}

# What a provider import may contain. Nothing else is accepted or stored.
PROVIDERS = {
    "instagram": "Instagram", "tiktok": "TikTok", "youtube": "YouTube", "facebook": "Facebook",
    "snapchat": "Snapchat", "x": "X (Twitter)", "whatsapp": "WhatsApp", "reddit": "Reddit",
    "discord": "Discord", "other": "Other app",
}
SCOPES = {
    "usage_minutes": "Time spent in the app each day",
    "sessions": "How many times you opened it each day",
    "peak_hour": "The hour of day you used it most",
}

# Features written to research exports (wide format), in order. Free-text notes are never exported.
RESEARCH_FEATURES = (
    list(MENTAL) + list(ACTIVITY) + ["imported_usage_minutes", "imported_sessions"]
)

NOT_DIAGNOSIS = (
    "This app records and summarises what you tell it. It is not a medical device and cannot diagnose "
    "any condition. Patterns shown are possible associations, not causes."
)
