# Deployment Guide — PayFlow IntentOS (Docker-Free)

This guide deploys the Express + SQLite backend to **Render** (free tier) and the React + Vite frontend to **Vercel** or **Netlify** (free tier).

---

## 1. Deploy Backend to Render

1. Push this repository to a public or connected GitHub repository.
2. Go to [Render Dashboard](https://dashboard.render.com/) -> **New +** -> **Web Service** (or **Blueprint** using `render.yaml`).
3. Configure the service settings (auto-populated if using `render.yaml`):
   - **Runtime:** Node
   - **Build Command:**
     ```bash
     npm install && npm --workspace=shared run build && npm --workspace=server run build
     ```
   - **Start Command:**
     ```bash
     npm --workspace=server run start
     ```
   - **Health Check Path:** `/api/health`
4. Set **Environment Variables** on Render:
   | Variable | Value | Notes |
   | :--- | :--- | :--- |
   | `NODE_ENV` | `production` | Enables production mode |
   | `CLIENT_URL` | `https://your-app.vercel.app` | Exact frontend origin (comma-separate multiple origins if needed) |
   | `GEMINI_API_KEY` | *(optional)* | Your Google AI Studio key; if omitted, deterministic parser runs |
   | `GEMINI_MODEL` | `gemini-3.8-flash` | Configurable Flash model |
   | `DB_PATH` | `./data/payflow.db` | Auto-created & auto-seeded on startup if empty |

5. Deploy and verify `https://<your-render-service>.onrender.com/api/health` returns:
   ```json
   { "ok": true, "counts": { "transactions": 600, "customers": 60 } }
   ```
   *(Note: Free Render instances sleep after inactivity. When the frontend loads during a cold start, the header displays a friendly "Server waking up from cold start" banner and retries `/api/health` automatically.)*

---

## 2. Deploy Frontend to Vercel (Recommended)

1. Go to [Vercel](https://vercel.com/new) and import the same GitHub repository.
2. Keep **Root Directory** as `.` (repo root — `vercel.json` is already configured).
3. Add the required **Environment Variable**:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Click **Deploy**. `vercel.json` automatically configures:
   - **Build Command:** `npm --workspace=shared run build && npm --workspace=client run build`
   - **Output Directory:** `client/dist`
   - **SPA Rewrite:** `/(.*) -> /index.html`

---

## 3. Alternative: Deploy Frontend to Netlify

1. Go to [Netlify](https://app.netlify.com/) -> **Add new site** -> **Import an existing project**.
2. Keep **Base directory** empty (`netlify.toml` at repo root configures build command, `client/dist` publish directory, and `/* -> /index.html` 200 redirect).
3. Add **Environment Variable**:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com`
4. Deploy.

---

## 4. Post-Deploy CORS Check
Once your Vercel/Netlify URL is live (e.g., `https://payflow-intentos.vercel.app`), copy that exact URL into Render's `CLIENT_URL` environment variable and trigger a manual redeploy of the Render service so CORS headers match your live frontend origin.
