**Demo Video link:** https://drive.google.com/file/d/1PJLwq_S_IuNuTLpnyeLj-0lSBtoI4bte/view?usp=sharing

**Vercel Link:** https://mentalhealthscore-frontend.vercel.app/



# Student Mental Health Score

A student wellbeing web app for daily check-ins, mental-health score estimates, personal history,
and optional, behavior-based support suggestions. It combines a React/TanStack frontend with a
FastAPI API and uses SQLite locally by default; PostgreSQL can be configured with
`DATABASE_URL`.

> **Important:** Scores and suggestions are for general awareness only. They are not a diagnosis,
> treatment recommendation, or substitute for professional care. The score model describes
> associations in its training data, not causes or individual clinical risk.

## Features

- Account registration, sign-in, profile, and onboarding
- Daily wellbeing check-ins and activity tracking
- Mental-health score estimates and prediction history
- Dashboard summaries and trends
- Personalized, optional wellness suggestions on the Support page
- Counsellor and crisis-support information
- Consent-controlled research features, with exports restricted to configured administrators

The app requires a daily check-in before showing the updated dashboard estimate. Prediction is
performed before the new score is saved; a failed prediction must not produce an updated dashboard.

## Technology

- **Frontend:** React, TypeScript, TanStack Start/Router, TanStack Query, Vite
- **Backend:** FastAPI, Pydantic, SQLAlchemy
- **Database:** SQLite by default; PostgreSQL supported through `DATABASE_URL`
- **Score inference:** compact random-forest model evaluated in TypeScript
- **Recommendation logic:** transparent, deterministic content-based ranking in Python

FastAPI handles authentication, persistence, tracking, and research endpoints. It does not run
Python model inference for score prediction. The compact forest is evaluated in the TanStack
server-side prediction flow, and the resulting estimate is saved through the API.

## Data

The score predictor uses the **Student Social Media and Mental Health Impact** dataset by
[Shiva Singh on Kaggle](https://www.kaggle.com/datasets/shivasingh4945/student-social-media-and-mental-health-impact).
The project copy is at
[`backend/datasets/Student Social Media And Mental Health Impact.csv`](backend/datasets/Student%20Social%20Media%20And%20Mental%20Health%20Impact.csv).
It contains 5,000 rows and 13 columns: 12 input features and the `Mental_Health_Score` target.
The inputs describe age, gender, country, academic level, social-media platform and purpose,
usage hours, unlocks, study hours, physical activity, sleep, and stress.

The training notebook's reported preparation removes duplicate rows, handles negative physical
activity values, groups countries, and checks outliers. The training set is split from the test
set before fitting preprocessing and model pipelines. The dataset's Kaggle page identifies the
data license as CC BY 4.0; preserve attribution and confirm the terms on the source page when
redistributing the dataset.

The recommendation engine can use descriptive 75th/95th-percentile references for usage, phone
unlocks, and study time from the supplied CSV. These are cohort comparisons, **not health
thresholds**. The score target is not used to train an intervention recommender.

## How the score model was trained

The score estimator is a scikit-learn regression pipeline trained offline on the dataset's
`Mental_Health_Score` target. The deployed model is a 100-tree `RandomForestRegressor`; inference
uses the saved forest rather than fitting a model in the web application.

The documented training workflow is:

1. Use a reproducible 70/30 train/test split with `random_state=42`.
2. Apply `log1p` and standard scaling to the skewed `Study_Hours` feature.
3. Standard-scale numeric inputs, encode `Stress_Level` in its natural order, and one-hot encode
   categorical inputs. The fitted preprocessing produces 38 model features.
4. Compare a linear-regression baseline with the default random forest.
5. Run a 15-iteration, 5-fold `RandomizedSearchCV` for a tuned forest and compare its held-out
   metrics. The default forest was retained because it performed better on the reported test
   split.

Reported results from that split:

| Model                             | Train R² | Test R² | Test MAE | Test RMSE |
| --------------------------------- | -------: | ------: | -------: | --------: |
| Linear regression                 |    0.724 |   0.740 |    0.536 |     0.676 |
| Random forest, default (deployed) |    0.981 |   0.878 |    0.347 |     0.463 |
| Random forest, tuned              |    0.955 |   0.865 |    0.369 |     0.487 |

These are results from one train/test split, not independent external or clinical validation.
The train/test gap for the deployed forest suggests some overfitting; use the estimates cautiously.
The current source checkout contains the inference and model-conversion code, not an automated
model-training pipeline. Retain or restore the original training notebook if you need to reproduce
the fit and evaluation.

### Private model asset

The compact model file is deliberately excluded from Git and is never included in the browser
bundle. Supply the approved model asset privately at
`backend/private/models/mental-health-rf-e8b046afe2.bin`, or set `MODEL_BINARY_PATH` to its
location. Do not commit the binary or a pickle model. If converting a trusted fitted pickle, use
the same scikit-learn version that created it:

```powershell
py -3 -m pip install scikit-learn joblib numpy
py -3 backend\scripts\convert_model.py C:\path\to\Mental_Health_Model.pkl backend\private\models\mental-health-rf-e8b046afe2.bin
```

The converter prints the model fingerprint and preprocessing constants. Replacing the model also
requires updating the matching preprocessing constants and model version in
[`frontend/src/lib/model.ts`](frontend/src/lib/model.ts). Only unpickle files you trust.

## How support suggestions are generated

There is **no fitted recommendation model**: the project has no labeled intervention outcomes
from which to train or validate one. Instead, `backend/app/recommendations/engine.py` ranks a
small catalog of optional, low-risk habits using reported behaviors, profile goals, recent
check-ins, activity summaries, and the user's own completion/feedback history. Some wording is
adapted to the user's academic level, platform, and use purpose. Demographics do not affect
ranking.

The existing score estimate is context only; recommendations do not claim to predict or cause a
score change. The application does not ask for a separate target score. Completing an activity is
not interpreted as evidence that it improved wellbeing. The Colab bundle's example plan is
illustrative, not a prediction or an outcome claim.

## Project layout

```text
backend/
  app/                  FastAPI routes, persistence models, schemas, recommender
  datasets/             Supplied CSV used for predictor training/reference statistics
  notebooks/            Colab action-plan notebook
  private/models/       Local-only compact score model (not committed)
  scripts/              Model conversion tooling
  tests/                Backend tests
frontend/
  src/                  TanStack application, model inference and pages
recommendation_bundle/  Colab-generated recommender example and metadata
```

## Run locally on Windows

Requirements: Node.js 20.19+ (or 22.12+) and Python 3.12+.

From the project root:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run setup:api
```

Open `.env` and replace `SECRET_KEY` and `INTERNAL_API_KEY` with private random values. The
example uses the local SQLite database at `backend/dev.db`. To use PostgreSQL, set
`DATABASE_URL` to a SQLAlchemy-compatible PostgreSQL connection string. Set `ADMIN_EMAILS` to the
account email(s) allowed to use restricted research features.

Start the API and web app in separate PowerShell terminals from the project root:

```powershell
npm run dev:api
```

```powershell
npm run dev
```

Open the local URL printed by Vite, normally <http://127.0.0.1:5173>. The API health endpoint is
<http://127.0.0.1:8000/health>; interactive API documentation is at
<http://127.0.0.1:8000/docs>.

The API creates missing tables in the configured database at startup. The compact model binary
must be supplied separately for score predictions to work.

## Tests and checks

```powershell
npm run typecheck
npm test
npm run build
```

For the backend tests, install the test-only requirements and run from the repository root:

```powershell
py -3 -m pip install -r backend\requirements-test.txt
py -3 -m unittest discover -s backend\tests
```

## Privacy and safety

- Never commit `.env`, database files, private model binaries/pickles, user records, or identifiable
  check-in notes.
- Research exports are restricted by administrator email and user consent.
- Crisis resources are provided separately from the recommender. If someone may be in immediate
  danger, contact local emergency services or a crisis service.
- This software is a student wellbeing project and is not clinically validated.
