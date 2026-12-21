"""Build a self-contained Colab notebook with the current recommendation inference source."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "app" / "recommendations" / "engine.py"
OUTPUT = ROOT / "notebooks" / "personalized_action_plan_colab.ipynb"


def markdown(source: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": source.splitlines(keepends=True)}


def code(source: str) -> dict:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": source.splitlines(keepends=True),
    }


engine_source = ENGINE.read_text(encoding="utf-8")
cells = [
    markdown(
        """# Personalized Student Wellness Action Plan (Colab)

This notebook packages a context-aware, content-based recommender alongside the existing
mental-health score predictor. It does **not** retrain or replace the existing predictor.

**Evidence limitation:** no intervention-outcome labels are available in the project. The
recommender therefore does not claim to learn which activities improve scores, and it does not
fabricate training labels or evaluation metrics. It ranks optional, general-wellness actions from
reported behavior, user goals, optional descriptive cohort percentiles, and the user's own
preferences/feedback. Completing an action is not treated as proof of effectiveness.

The project copy is at `backend/datasets/Student Social Media And Mental Health Impact.csv`.
Colab cannot access the local workspace directly, so upload that file in the next cell if you want
dataset EDA and optional cohort context. It is not an intervention dataset. Its source/license
were not included in the project; verify them before redistribution. Do not upload private user
records, `dev.db`, secrets, or identifiable notes.

The optional starting references are from [CDC adult sleep guidance](https://www.cdc.gov/sleep/about/index.html)
and the [WHO physical activity guidance](https://www.who.int/news-room/fact-sheets/detail/physical-activity).
They are not individualized medical advice; personal goals can override them.
"""
    ),
    code(
        """%pip -q install pandas numpy matplotlib seaborn

import json

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns

print("Environment ready. No recommendation training labels or fitted predictive model are required.")
"""
    ),
    markdown(
        """## 1. Optional dataset upload

Upload the project copy of `Student Social Media And Mental Health Impact.csv` from
`backend/datasets/` to run EDA. The CSV has 5,000 rows and these columns:
`Age`, `Gender`, `Country`, `Academic_Level`, `Most_Used_Platform`, `Purpose_Of_Use`,
`Avg_Daily_Usage_Hours`, `Daily_Unlocks`, `Study_Hours`, `Physical_Activity_Hours`,
`Sleep_Hours_Per_Night`, `Stress_Level`, and `Mental_Health_Score`. Verify its original source
and license before redistribution. You may skip upload and continue with the recommendation
example.
"""
    ),
    code(
        """try:
    from google.colab import files
    uploaded = files.upload()
except ImportError:
    uploaded = {}

csv_names = [name for name in uploaded if name.lower().endswith(".csv")]
if len(csv_names) > 1:
    print("Multiple CSVs uploaded; using the first only. No files will be merged automatically.")
csv_file = csv_names[0] if csv_names else None
df = pd.read_csv(csv_file) if csv_file else None
if df is None:
    print("No CSV uploaded; continuing without dataset-based EDA/reference percentiles.")
else:
    print(f"Loaded {csv_file!r} for this Colab session: {df.shape[0]:,} rows x {df.shape[1]:,} columns.")
    print("Column names and data types:")
    display(pd.DataFrame({"column": df.columns, "dtype": df.dtypes.astype(str).values}))
    print(f"Exact duplicate rows (investigate before removal): {int(df.duplicated().sum()):,}")
    print("Missing values by column:")
    display(df.isna().sum().sort_values(ascending=False).to_frame("missing"))
    print("Descriptive summary:")
    display(df.describe(include="all").T)

    range_aliases = {
        "age": (["age"], 18, 24),
        "avg_daily_usage_hours": (["avg_daily_usage_hours", "average_daily_usage_hours",
                                   "daily_social_media_usage_hours"], 0, 24),
        "daily_unlocks": (["daily_unlocks", "daily_phone_unlocks", "phone_unlocks_per_day"], 0, 2000),
        "study_hours": (["study_hours", "daily_study_hours", "hours_spent_studying"], 0, 24),
        "physical_activity_hours": (["physical_activity_hours", "daily_physical_activity_hours"], 0, 24),
        "sleep_hours_per_night": (["sleep_hours_per_night", "sleep_hours", "daily_sleep_hours"], 0, 24),
    }
    normalized_columns = {
        "".join(ch.lower() for ch in str(column) if ch.isalnum()): column
        for column in df.columns
    }
    range_audit = []
    for feature, (aliases, lower, upper) in range_aliases.items():
        column = next(
            (normalized_columns.get("".join(ch.lower() for ch in alias if ch.isalnum()))
             for alias in aliases
             if "".join(ch.lower() for ch in alias if ch.isalnum()) in normalized_columns),
            None,
        )
        if column is None:
            continue
        values = pd.to_numeric(df[column], errors="coerce")
        valid = values.dropna()
        q1, q3 = valid.quantile([0.25, 0.75]) if len(valid) else (np.nan, np.nan)
        iqr = q3 - q1
        range_audit.append({
            "feature": feature,
            "column": column,
            "non_numeric_or_missing": int(values.isna().sum()),
            "outside_existing_model_range": int(((values < lower) | (values > upper)).sum()),
            "IQR_outliers_to_review": int(((values < q1 - 1.5 * iqr) | (values > q3 + 1.5 * iqr)).sum())
            if len(valid) else 0,
        })
    print("Range and potential-outlier audit (flags only; no records are changed or dropped):")
    display(pd.DataFrame(range_audit))

    numeric = df.select_dtypes(include="number")
    if not numeric.empty:
        display(numeric.hist(figsize=(14, 10), bins=20))
        plt.tight_layout()
        plt.show()
        if len(numeric.columns) > 1:
            plt.figure(figsize=(min(14, 1.1 * len(numeric.columns)), 8))
            sns.heatmap(numeric.corr(), cmap="vlag", center=0, annot=False)
            plt.title("Numeric feature correlations (association only)")
            plt.tight_layout()
            plt.show()

    categorical = df.select_dtypes(exclude="number")
    for column in list(categorical.columns)[:8]:
        print(f"Top categories for {column!r}:")
        display(df[column].astype("string").value_counts(dropna=False).head(10).to_frame("count"))

    score_candidates = {
        "mentalhealthscore", "mentalhealthscoretarget", "mentalhealthindex",
        "mentalhealthscoreestimate", "score",
    }
    score_column = next(
        (column for column in df.columns
         if "".join(ch.lower() for ch in str(column) if ch.isalnum()) in score_candidates),
        None,
    )
    if score_column and score_column in numeric.columns:
        print(f"Behavior/score correlations for {score_column!r} (not causal and not intervention effects):")
        display(numeric.corr()[score_column].drop(score_column).sort_values().to_frame("correlation"))
    else:
        print("No recognized mental-health score column found; no outcome correlation was calculated.")
"""
    ),
    markdown(
        """## 2. Optional behavioral cohort references

The current model's behavioral columns may use different names. Review/edit `COLUMN_MAP` to map
only genuinely equivalent fields. The 75th/95th percentiles below describe this uploaded sample;
they are not healthy/unhealthy cutoffs or clinical norms. These references only affect relative
ranking for usage, unlocks, and study hours.
"""
    ),
    code(
        """def normalize_column(value):
    return "".join(ch.lower() for ch in str(value) if ch.isalnum())

ALIASES = {
    "avg_daily_usage_hours": ["avg_daily_usage_hours", "average_daily_usage_hours",
                              "daily_social_media_usage_hours", "avg_daily_usage"],
    "daily_unlocks": ["daily_unlocks", "daily_phone_unlocks", "phone_unlocks_per_day",
                      "daily_unlock_count"],
    "study_hours": ["study_hours", "daily_study_hours", "hours_spent_studying"],
}

COLUMN_MAP = {
    feature: next(
        (column for alias in names
         for column in (df.columns if df is not None else [])
         if normalize_column(column) == normalize_column(alias)),
        None,
    )
    for feature, names in ALIASES.items()
}
print("Automatically detected columns:", COLUMN_MAP)
print("Edit COLUMN_MAP above if a valid matching column uses a different name.")

reference_profiles = {}
if df is not None:
    for feature, column in COLUMN_MAP.items():
        if column is None:
            continue
        values = pd.to_numeric(df[column], errors="coerce").dropna()
        if len(values) >= 5:
            reference_profiles[feature] = {
                "q75": float(values.quantile(0.75)),
                "q95": float(values.quantile(0.95)),
            }
print("Descriptive cohort references:", reference_profiles)
"""
    ),
    markdown(
        """## 3. Load the inference engine

The next cell embeds the exact standard-library engine from this project in the notebook, so the
Colab file remains runnable on its own. The source is also included in the ZIP bundle below for
future FastAPI integration.
"""
    ),
    code("%%writefile recommendation_engine.py\n" + engine_source + "\n"),
    code(
        "from pathlib import Path\n"
        "engine_source = Path('recommendation_engine.py').read_text(encoding='utf-8')\n"
        "import importlib.util\n"
        "import sys\n"
        "spec = importlib.util.spec_from_file_location('recommendation_engine', 'recommendation_engine.py')\n"
        "recommendation_engine = importlib.util.module_from_spec(spec)\n"
        "sys.modules[spec.name] = recommendation_engine\n"
        "spec.loader.exec_module(recommendation_engine)\n"
        "generate_action_plan = recommendation_engine.generate_action_plan\n"
        "print('Loaded', recommendation_engine.RECOMMENDATION_VERSION)\n"
    ),
    markdown(
        """## 4. Generate a structured plan

Replace the example profile and scores with a real user's existing model inputs and latest
prediction when testing privately. The values below are illustrative test inputs, not a real
person or model evaluation. Higher target scores are user-selected planning goals, not guaranteed
outcomes. General adult sleep/activity references are optional starting points and should be
adapted to personal circumstances.

The ranker validates all 12 existing predictor inputs. Age, gender, and country are not used to
rank actions; study level, platform, and use purpose adapt context wording.
"""
    ),
    code(
        """example_profile = {
    "age": 20,
    "gender": "Female",
    "country": "USA",
    "academic_level": "Undergraduate",
    "most_used_platform": "Instagram",
    "purpose_of_use": "Entertainment",
    "avg_daily_usage_hours": 5.0,
    "daily_unlocks": 170,
    "study_hours": 4.0,
    "physical_activity_hours": 0.2,
    "sleep_hours_per_night": 6.0,
    "stress_level": "High",
}
example_current_score = 5.2  # Illustrative input from the existing score predictor.
example_target_score = 6.5  # User-selected goal; not a prediction.
user_goals = {
    "sleep_hours": 8.0,
    "movement_minutes_per_week": 150.0,
    # Optional personal targets can be supplied instead of cohort percentiles:
    # "daily_usage_hours": 4.0,
    # "daily_unlocks": 120,
}

example_plan = generate_action_plan(
    example_profile,
    example_current_score,
    example_target_score,
    goals=user_goals,
    reference_profiles=reference_profiles,
)
print(json.dumps(example_plan, indent=2, ensure_ascii=False))
"""
    ),
    markdown(
        """## 5. Adapt using the user's own preferences and history

Pass recent action completion/skips and helpfulness feedback on a later request. These affect
repetition and preference only; the recommender does not infer that an action caused a score
change. Keep plan/history persistence in the application, not in this temporary Colab runtime.
"""
    ),
    code(
        """from datetime import date

first_action = example_plan["recommendations"][0]["action_id"]
adapted_plan = generate_action_plan(
    example_profile,
    example_current_score,
    example_target_score,
    goals=user_goals,
    reference_profiles=reference_profiles,
    interaction_history=[{
        "action_id": first_action,
        "status": "skipped",
        "date": date.today().isoformat(),
    }],
    feedback={first_action: 2},
    previous_plan=example_plan,
)
print("Previously skipped:", first_action)
print("Next plan:", [item["action_id"] for item in adapted_plan["recommendations"]])
print("No intervention effect is inferred from this adaptation.")
"""
    ),
    markdown(
        """## 6. Sanity checks (not efficacy metrics)

These checks verify input-sensitive ranking, JSON compatibility, and repeat-plan stability. They
are software checks only—not clinical validation, recommendation-quality metrics, or proof that
any action improves a mental-health score.
"""
    ),
    code(
        """import json

json.dumps(example_plan)
same_inputs = generate_action_plan(
    example_profile, example_current_score, example_target_score,
    goals=user_goals, reference_profiles=reference_profiles, previous_plan=example_plan,
)
assert same_inputs == example_plan, "Unchanged inputs should reuse the same plan."

sleep_profile = {**example_profile, "sleep_hours_per_night": 4.0,
                 "physical_activity_hours": 0.5, "stress_level": "Low",
                 "avg_daily_usage_hours": 2.0, "daily_unlocks": 50}
sleep_plan = generate_action_plan(
    sleep_profile, example_current_score, example_target_score,
    goals=user_goals, reference_profiles={},
)
print("Example top action:", example_plan["recommendations"][0]["action_id"])
print("Different sleep-focused profile top action:", sleep_plan["recommendations"][0]["action_id"])
assert sleep_plan["recommendations"][0]["action_id"] == "sleep_wind_down"
assert example_plan["recommendations"][0]["action_id"] != sleep_plan["recommendations"][0]["action_id"]
print("Sanity checks passed. No model efficacy metrics were computed.")
"""
    ),
    markdown(
        """## 7. Export an integration bundle

This bundle contains the inference source, metadata, and an explicitly illustrative example plan.
There is no fitted model binary because this architecture has no intervention-outcome training
labels. The existing score model binary/version is not modified.
"""
    ),
    code(
        """from pathlib import Path
import json
import zipfile

bundle = Path("recommendation_bundle")
bundle.mkdir(exist_ok=True)
(bundle / "recommendation_engine.py").write_text(engine_source, encoding="utf-8")
(bundle / "model_metadata.json").write_text(json.dumps({
    "recommendation_version": recommendation_engine.RECOMMENDATION_VERSION,
    "score_model_version": recommendation_engine.SCORE_MODEL_VERSION,
    "architecture": "context-aware content-based action ranking",
    "fitted_recommendation_model": None,
    "training_status": "not applicable: no labeled intervention outcomes",
    "dataset_used_for_intervention_training": None,
    "example_plan_is_illustrative": True,
    "uses_demographics_for_ranking": False,
}, indent=2), encoding="utf-8")
(bundle / "example_plan.json").write_text(
    json.dumps({"illustrative_only": True, "plan": example_plan}, indent=2, ensure_ascii=False),
    encoding="utf-8",
)

bundle_zip = Path("recommendation_bundle.zip")
with zipfile.ZipFile(bundle_zip, "w", compression=zipfile.ZIP_DEFLATED) as archive:
    for path in bundle.iterdir():
        archive.write(path, arcname=path.name)
print(f"Created {bundle_zip.resolve()}")
try:
    from google.colab import files
    files.download(str(bundle_zip))
except ImportError:
    print("Download the bundle from the notebook file browser.")
"""
    ),
]

notebook = {
    "cells": cells,
    "metadata": {
        "colab": {"name": OUTPUT.name, "provenance": []},
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 5,
}
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
OUTPUT.write_text(json.dumps(notebook, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"Wrote {OUTPUT}")
