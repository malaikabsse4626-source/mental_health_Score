# Project Revival development notes

- The frontend is a TanStack Start app; FastAPI owns authentication, persistence, tracking,
  and research endpoints.
- The mental-health score is produced by evaluating the compact random-forest file in
  TypeScript (`frontend/src/lib/model.ts`), not by running Python in the web server.
- Keep the model binary private and outside the client bundle. When replacing the model,
  update the compact model asset, preprocessing constants, model version, and score tiers
  together.
- The FastAPI backend uses SQLAlchemy models in `backend/app/models.py`. SQLite is the local
  default; `DATABASE_URL` can point to Neon PostgreSQL.
- Research exports require an admin email and are restricted to users with the relevant
  consent.
- Frontend source and tooling live in `frontend/`; FastAPI code, its requirements, local
  database, and model-conversion tooling live in `backend/`.
- Use `README.md` for local setup and run instructions.
