# Auth, profile and saved predictions for the Student Mental Health Score API

FastAPI + PostgreSQL + argon2 password hashing + JWT bearer tokens. Sign-up, login, profile,
saved prediction history, account deletion. Tested against SQLite and PostgreSQL 16 (20 tests).

## Run locally (SQLite, no setup)

```bash
python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp /path/to/Mental_Health_Model.pkl .                     # your trained pipeline; not committed to git
uvicorn app.main:app --port 8000 --reload
# in a second terminal, serve the frontend from an allowed origin:
cd frontend && python -m http.server 5500                 # open http://localhost:5500/account.html
pytest                                                    # needs the .pkl in this folder
```

With no `DATABASE_URL` the app creates `dev.db` (SQLite). Fine for a demo on your laptop, not for a hosted app.

## Free cloud database: Neon (PostgreSQL)

1. Sign up at neon.com (no card). Create a project; choose the region nearest your API.
2. In the project, open **Connect** and copy the **direct** connection string (host without `-pooler`).
   It looks like `postgresql://user:pass@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.
3. Put it in `DATABASE_URL` (locally in `.env`, in production in your host's environment-variable settings).
   The app rewrites the scheme for the psycopg driver itself, so paste it unchanged.
4. Start the API once. Tables `users`, `profiles` and `submissions` are created automatically.
5. Check data in Neon's **Tables** view or SQL Editor: `select id, email, created_at from users;`

Free-plan facts to plan around (checked December 2026, re-check before relying on them):
1 GB storage per project, compute suspends after 5 minutes idle (first request afterwards is slower),
no expiry. Writes fail at 1 GB rather than billing you.

## Free API hosting: Render

- New **Web Service** from your GitHub repo. Build: `pip install -r requirements.txt`.
  Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`
- Environment: `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS` (your frontend's exact origin), `MODEL_PATH`.
- Free services sleep after about 15 minutes idle and take around a minute to wake; the local disk is wiped
  on every restart. Your model file must therefore be in the repo, or downloaded at startup from object storage.
  A ~25 MB pickle in git is poor practice; Git LFS or a release asset + startup download is better.
- Do not use Render's free Postgres for this: it expires after 30 days.

## Connect your existing prediction page

1. Send the token: add `Authorization: Bearer <token>` to the `/predict` request
   (`sessionStorage.getItem("access_token")` if the page is served from the same origin as `account.html`),
   and redirect to `account.html` on a 401.
2. Change the age input to `min="18" max="24"`. The API rejects anything else on purpose: the model was
   trained on ages 18-24 and cannot extrapolate.
3. Study + sleep + activity hours above 24 now return a 422 on those fields.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | /auth/register | no | create account, returns token |
| POST | /auth/login | no | returns token (5 failed tries per 15 min per IP+email) |
| GET / PUT | /me | yes | read / update profile |
| DELETE | /me | yes | delete account and all submissions (password required) |
| POST | /predict | yes | run model, save submission |
| GET | /history | yes | your last submissions |
| GET | /health | no | liveness (does not touch the database) |

## Known gaps (deliberate, in order of how much they matter before real users)

- No email verification or password reset (needs an email provider).
- Access token only, 60-minute expiry, stored in sessionStorage (readable by any XSS). No refresh/revocation.
- Login limiter is in memory: per process, reset on restart.
- `create_all` instead of Alembic migrations.
- Submissions have no ground-truth label, so nothing here can retrain the model yet.
- Registration reveals whether an email is already registered.
