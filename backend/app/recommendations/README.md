# Personalized action-plan recommender

## Architecture and evidence limits

The app has one existing mental-health score predictor, profile inputs, daily check-ins, and
activity logs. It has no labeled history showing which interventions were helpful or what outcomes
followed an intervention. Therefore this implementation uses a deterministic, context-aware,
content-based ranker rather than fitting a supervised model, clustering users into unsupported
clinical groups, or inventing intervention labels. The random-forest score model is not changed.

Recommendations are ranked from reported behavior, user-selected goals, optional cohort
percentiles, and the user's own preference/interaction history. The existing model estimate
modestly scales behavior-derived priorities. The app does not request or estimate a separate
target score. Age, gender, and country are validated but intentionally do not affect ranking.
Academic level, platform, use purpose, and saved focus area adapt relevance or wording. Dataset
percentile references are descriptive of that file only; they are not health thresholds.

The supplied `Student Social Media And Mental Health Impact.csv` is stored at
`backend/datasets/Student Social Media And Mental Health Impact.csv`. It has 5,000 data rows and
13 columns, including the existing 12 predictor inputs and `Mental_Health_Score`. Its source-page
provenance and license were not included, so verify those before redistribution. The backend
loads behavioral percentiles from this local file once at startup; the Colab notebook prompts you
to upload a copy because Colab cannot read local workspace files directly. No separate datasets
are merged. A score/check-in label is not an intervention-effect label.

There is no recommendation-model hyperparameter search or predictive metric report: there is no
fitted recommendation model or ground-truth intervention outcome to evaluate. Unit tests check
input validation, JSON output, adaptation behavior, and whether distinct behavioral profiles
change ranking. They are software checks, not efficacy evidence.

## Run locally

From the repository root:

```powershell
py -3 -m pip install -r backend\requirements-test.txt
py -3 -m unittest discover -s backend\tests
```

FastAPI endpoint tests use `backend/requirements-test.txt`. The inference engine itself uses only
the Python standard library. The authenticated endpoints are:

- `GET /support/plan`: read the active plan, or `null`.
- `POST /support/generate-plan`: create a plan when current inputs change; identical requests reuse
  the persisted plan.
- `PATCH /support/activities/{activity_id}`: update an activity's pending/completed/skipped state.
- `POST /support/feedback`: save a 1–5 helpfulness rating and adapt the plan.

Plans, activity status, and feedback use three additive tables in the existing database. The app's
existing idempotent `Base.metadata.create_all()` startup creates those tables without altering
existing table definitions or migrating existing user data. Plans are user-scoped, retain
superseded versions, and preserve completed statuses when an action carries forward. A recent
check-in newer than the latest model estimate blocks regeneration until scoring succeeds.

Example inference call:

```python
from backend.app.recommendations import generate_action_plan

plan = generate_action_plan(
    profile=profile_from_existing_score_inputs,
    current_score=latest_existing_model_score,
    goals={"sleep_hours": 8, "movement_minutes_per_week": 150},
    checkins=recent_checkins,
    activity_summary=recent_activity_summary,
    interaction_history=recent_action_outcomes,
    feedback={"sleep_wind_down": 4},
)
```

The profile uses the same 12 fields as the current predictor. `goals`, check-ins, activity
summaries, action outcomes, and feedback are optional. Screen use, unlocks, and study time are
compared with percentiles computed from the included dataset; these comparisons are descriptive,
not healthy/unhealthy labels. A completion only affects whether an action is repeated; it is never
treated as evidence that the action improved a score.
The default sleep goal is 7 hours for adults, consistent with [CDC guidance](https://www.cdc.gov/sleep/about/index.html);
the default movement reference is 150 minutes per week, consistent with [WHO guidance](https://www.who.int/news-room/fact-sheets/detail/physical-activity).
Users may supply different goals, and these references are not individualized medical advice.

## Run in Google Colab

Open `backend/notebooks/personalized_action_plan_colab.ipynb` in Colab and run the cells in order.
The notebook is self-contained and:

1. Lets you upload the student social-media CSV for inspection and exploratory analysis.
2. Detects common behavioral column names and lets you map dataset columns explicitly.
3. Uses optional 75th/95th percentile references only for relative context.
4. Includes the standard-library recommendation engine and a clearly labeled example input.
5. Demonstrates preference/completion adaptation without fabricating outcome metrics.
6. Exports a ZIP bundle containing the inference module, metadata, and example JSON plan.

The uploaded dataset is optional for running example recommendations. Do not upload `dev.db`,
private user records, secrets, or identifiable check-in notes. Verify the dataset's source and
license before uploading or redistributing it. The notebook does not claim clinical validation.

## Integration boundary

`generate_action_plan` is served by `backend/app/routes/support.py`. The existing score predictor
remains independent and unchanged. The support page retrieves/generates its plan from the
authenticated API and displays model estimate history, personalized recommendations, completion
state, and feedback. Crisis and counsellor routing remain separate from this general-wellness
recommender.
