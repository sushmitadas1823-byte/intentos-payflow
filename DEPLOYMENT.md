# Deployment Guide — Single Service on Render (Free Tier)

PayFlow IntentOS deploys as **one single Render Web Service**: Express serves both the REST API (`/api/*`) and the compiled React SPA (`client/dist`) from one live URL, with zero CORS headaches and automatic SQLite seeding on startup.

---

## Option A: One-Click Blueprint (`render.yaml`)

1. Sign in to [Render](https://dashboard.render.com/) using your GitHub account.
2. Click **New +** (top-right) -> **Blueprint**.
3. Select your repository: **`sushmitadas1823-byte/intentos-payflow`**.
4. Render automatically reads [`render.yaml`](render.yaml) (`payflow-intentos` free web service).
5. When prompted for `GEMINI_API_KEY`, either paste your Google AI Studio key or leave it blank (the deterministic rule-based parser activates automatically).
6. Click **Apply** and wait ~3–4 minutes for the build and startup to finish.

---

## Option B: Click-by-Click Manual Setup on Render Dashboard

If you prefer creating the Web Service manually:

1. Go to [Render Dashboard](https://dashboard.render.com/) -> click **New +** -> **Web Service**.
2. Connect GitHub and choose **`sushmitadas1823-byte/intentos-payflow`**.
3. Fill in these exact settings:
   - **Name:** `payflow-intentos` (or any name you like)
   - **Language / Runtime:** `Node`
   - **Branch:** `main`
   - **Root Directory:** *(leave blank)*
   - **Build Command:**
     ```bash
     npm ci && npm run build
     ```
   - **Start Command:**
     ```bash
     npm start
     ```
   - **Instance Type:** `Free`
4. Click **Advanced** -> **Health Check Path**: `/api/health`
5. Under **Environment Variables**, add:

   | Key | Value | Required? | Notes |
   | :--- | :--- | :--- | :--- |
   | `NODE_ENV` | `production` | Yes | Enables production static SPA serving |
   | `NODE_VERSION` | `22.14.0` | Yes | Ensures Node 22 LTS with `better-sqlite3` prebuilds |
   | `DB_PATH` | `./data/payflow.db` | Yes | Ephemeral SQLite path (auto-created & seeded on boot) |
   | `GEMINI_MODEL` | `gemini-3.8-flash` | No | Default Gemini Flash model |
   | `GEMINI_API_KEY` | *(blank or your key)* | No | Optional; rule-based fallback works without it |

6. Click **Create Web Service**.

---

## Verify Your Live Deployment

Once Render shows **Live**, open your URL (e.g. `https://payflow-intentos.onrender.com`):
1. Check `https://<your-app>.onrender.com/api/health` — it should return `"ok": true` and `"counts": { "transactions": 600, "customers": 60 }`.
2. Open `https://<your-app>.onrender.com/` and click **1. Why payments failed today** to verify the live UI.
3. **Cold-start note:** Free Render services sleep after 15 minutes of inactivity. On the first visit after sleeping, the header displays *"Server waking up, please wait ~30–60s"* and polls `/api/health` automatically until ready.
4. **Ephemeral disk note:** Whenever Render restarts the container, SQLite starts empty and automatically recreates tables + seeds 60 customers and 600 transactions on boot so your demo is never blank.
