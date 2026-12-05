# PayFlow IntentOS — Intent-Native Web Navigation

> **Challenge:** SNH-WD-05 (WebIntentOS — Intent-Based Web Navigation)  
> **Product:** PayFlow — A Payments Operations Console where natural-language goals drive real, schema-validated, RBAC-checked, state-verified application workflows instead of passive chatbot replies.

---

## The Problem
Modern operational SaaS dashboards force users to think in UI trees (`menu -> page -> search -> filter -> export`) instead of goals (*"Find why payments failed today"* or *"Prepare a report of last month's failed payments"*). Meanwhile, naive AI "chatbots" bolted onto web apps either hallucinate answers from stale text or cannot safely manipulate live application state with permissions, verification, and auditability.

## Our Solution
**IntentOS** embeds a deterministic workflow kernel directly inside the PayFlow Payments Operations Console:
1. **The LLM only proposes; deterministic code decides and executes.** Gemini translates natural language into a strict JSON intent and candidate step list—it never holds credentials or executes mutations.
2. **Shortest Valid Path Planning:** Plans are validated against shared Zod parameter schemas and optimized (e.g., skipping redundant navigation if already on the target page).
3. **Real App State Manipulation:** Steps drive the live Zustand store, React Router routes, active filter chips, row highlights, comparison drawers, failure analysis cards, and SQLite-backed CSV reports.
4. **Zero Single Point of Failure:** If `GEMINI_API_KEY` is absent, invalid, rate-limited, or times out, a deterministic rule-based parser handles requests seamlessly. Prompt injections and gibberish are safely rejected without executing any action.

---

## Key Features
- **Always-Visible Command Bar + `Ctrl/Cmd+K` Palette + Voice Input** (Web Speech API)
- **One-Click Demo Scenarios Bar** + **First-Load Onboarding Banner**
- **Typed Action Registry (10 Actions):** `navigate`, `set_filter`, `search_transactions`, `open_transaction`, `select_transactions`, `compare_items`, `explain_failure`, `generate_report`, `refund_transaction`, `export_csv`
- **RBAC Permission Validator & Header Role Switcher (`Admin`, `Analyst`, `Viewer`)**
- **Live Animated Workflow Timeline:** Shows honest provenance (`Interpreted by Gemini` or `Interpreted by rule-based fallback`), collapsible step details, timings, verification checks, and interactive clarification cards
- **Failure Recovery & Dev Tools:** Fault-injection toggles for transient API timeouts (automatic retry + recovery) and persistent outages (alternative path + Zustand snapshot rollback)
- **Immutable SQLite Audit Trail:** Search, filter by role/outcome/date, expand full step traces, and **Replay** any run (including blocked or failed runs)

---

## Architecture Summary
`User Input` -> `Sanitizer & Rate Limiter` -> `Intent Interpreter (Gemini 3.8 Flash + Rule-Based Fallback)` -> `Workflow Planner (Zod + Shortest Path)` -> `Snapshot Capture` -> `Per-Step Gate (RBAC Permission -> Execute -> State Verifier -> Retry/Rollback)` -> `SQLite Audit Trail`

```mermaid
flowchart LR
    U["User Goal"] --> INT{"Intent Interpreter"}
    INT -->|"GEMINI_API_KEY"| GEM["Gemini 3.8 Flash (JSON)"]
    INT -->|"Fallback / Offline"| RULE["Rule-Based Parser"]
    GEM --> PLAN["Workflow Planner (Zod)"]
    RULE --> PLAN
    PLAN --> PERM{"RBAC Check"}
    PERM -->|"Allowed"| EXEC["Execute (Zustand + API)"]
    PERM -->|"Denied"| BLK["Block + Explain"]
    EXEC --> VER{"State Verifier"}
    VER -->|"Pass"| AUD[("SQLite Audit Trail")]
    VER -->|"Fail"| REC["Retry / Rollback"]
    BLK --> AUD
    REC --> AUD
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full system diagram and trade-offs, and [CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md) for a plain-English module-by-module explanation plus 25 viva questions.

---

## Tech Stack
- **Frontend:** React 19, Vite 7, TypeScript, Tailwind CSS v4, Zustand, React Router, Recharts, Lucide Icons, Zod
- **Backend:** Node.js, Express, TypeScript, SQLite (`better-sqlite3`), `express-rate-limit`
- **Shared Contracts:** `@intentos/shared` workspace package (types, Zod schemas, RBAC matrix, rule-based parser)
- **LLM:** Google Gemini API (`gemini-3.8-flash` default, configurable via `GEMINI_MODEL`) with deterministic fallback
- **Quality & Testing:** ESLint 9, Prettier, Vitest (37 unit, integration, and E2E tests)

---

## Setup in Under 5 Commands

```bash
git clone <your-repo-url> && cd spectov
npm install
cp .env.example .env
npm run seed
npm run dev
```
*(On Windows PowerShell where `npm.ps1` is restricted by ExecutionPolicy, use `npm.cmd` instead of `npm`.)*

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000` (auto-creates tables & seeds 60 customers + 600 transactions on startup if empty)

---

## Environment Variables (`.env.example`)
| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `4000` | Express API port |
| `CLIENT_URL` | No | `http://localhost:5173` | Strict CORS allowed origin(s), comma-separated |
| `GEMINI_API_KEY` | No | `""` | Optional Google AI Studio API key; omitted -> deterministic parser |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Configurable Gemini Flash model ID |
| `DB_PATH` | No | `./data/payflow.db` | SQLite database file path |
| `VITE_API_URL` | Prod | `http://localhost:4000` | Backend API base URL for Vercel/Netlify production builds |

---

## 6 Demo Scenarios
1. **"Find why payments failed today"** -> Navigates to Transactions, filters `failed` + `today`, runs root-cause breakdown, highlights `BANK_TIMEOUT` rows, displays summary card.
2. **"Prepare a report of last month's failed payments"** -> Filters last month's failures, persists report in SQLite, downloads real CSV, opens Reports.
3. **"Compare transactions TX-1001, TX-1002 and TX-1003"** -> Opens side-by-side Compare Drawer.
4. **As Viewer: "Refund transaction TX-1001"** -> Blocked before execution (`Issuing refunds requires Admin role`) and logged to Audit Trail.
5. **Ambiguous input: "show me the bad ones"** -> Shows clickable clarification options instead of guessing.
6. **Failure recovery (Dev Tools `Force API Timeout`)** -> Hits simulated `504`, retries once automatically, recovers, and completes.

---

## Test, Lint & Production Build Commands
```bash
npm test       # Runs 8 Vitest suites (37 tests)
npm run lint   # ESLint check across all workspaces
npm run build  # TypeScript + Vite production build
```

For Render + Vercel/Netlify deployment steps, see [DEPLOYMENT.md](DEPLOYMENT.md).  
For the 6 screenshots to capture before submission, see [docs/screenshots/README.md](docs/screenshots/README.md).

---

## Known Limitations
- **Demo dataset & auth:** Ships with 600 seeded transactions and a header Role Switcher (`Admin` / `Analyst` / `Viewer`) for live RBAC demonstration rather than external OIDC/SSO login.
- **Ephemeral free-tier storage:** On free Render hosting, SQLite resets on container cold restarts; startup auto-seeding restores baseline demo data immediately.
- **Voice input support:** Web Speech API microphone input requires a Chromium-based browser; the button hides automatically when unsupported.
- **Single-tenant scope:** Designed as a single-tenant console; multi-tenancy scaling is outlined in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## AI & Third-Party Tools Disclosure

This project was built as an individual entry for SpectoV National Hackathon (SNH'26),
Web Development track, challenge SNH-WD-05.

- **AI-assisted development:** The code was developed with the help of AI coding tools
  (Antigravity). I reviewed the generated code, tested all demo scenarios myself, and can
  explain the architecture and every module.
- **Gemini API (optional):** Used only to convert a user's goal into a structured intent
  and proposed plan. It never executes actions. If no API key is set, or the call fails,
  a deterministic rule-based parser is used instead.
- **Open-source libraries:** React, Vite, TypeScript, Tailwind CSS, Zustand, Recharts,
  React Router, Express, better-sqlite3, Zod, Vitest, and others listed in `package.json`.
- **Data:** All transactions and customers are fictional, generated by the seed script
  (`npm run seed`). No real payment or personal data is used.

## Author

Sushmita Das, MCA (Data Science and Informatics), NIT Patna
GitHub: https://github.com/sushmitadas1823-byte
In accordance with hackathon transparency guidelines:
- **AI-Assisted Development:** Architecture, code scaffolding, tests, and documentation were developed with **Google Antigravity** (AI coding assistant). All generated logic was reviewed, tested, and verified locally.
- **Runtime AI Model:** Optionally integrates the **Google Gemini API** (`gemini-3.8-flash`) strictly for natural-language-to-JSON intent proposal, backed by a 100% deterministic rule-based parser so the application functions fully with no LLM key.
- **Open-Source Libraries:** React, Vite, TypeScript, Tailwind CSS, Zustand, React Router, Recharts, Lucide React, Zod, Express, `better-sqlite3`, `express-rate-limit`, `cors`, `dotenv`, `concurrently`, ESLint, Prettier, and Vitest.
