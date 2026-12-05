# Judging & Expected Outputs Map — PayFlow IntentOS

## 1. Mapping to the 7 Expected Outputs

| Expected Output | How PayFlow IntentOS Delivers It | Primary Files |
| :--- | :--- | :--- |
| **1. Intent Interpretation** | Converts natural language (English, typos, Hinglish) into `{ intent, entities, confidence, needsClarification, proposedPlan }` using Gemini (`gemini-3.8-flash`) or automatic rule-based fallback; rejects prompt injections & gibberish safely. | [geminiParser.ts](server/src/services/geminiParser.ts), [ruleParser.ts](shared/src/ruleParser.ts), [intent.ts](server/src/routes/intent.ts) |
| **2. Workflow Generation** | Validates every proposed step against Action Registry Zod schemas and optimizes into the shortest valid path (skipping redundant `navigate` or auto-prepending required routes). | [workflowPlanner.ts](client/src/engine/workflowPlanner.ts), [schemas.ts](shared/src/schemas.ts) |
| **3. Permission Validation** | Evaluates every step against the `Admin` / `Analyst` / `Viewer` permission matrix before execution AND enforces RBAC server-side (`403 Forbidden`) on mutating routes (`/refund`, `/reports`). | [permissions.ts](shared/src/permissions.ts), [permissionValidator.ts](client/src/engine/permissionValidator.ts), [transactions.ts](server/src/routes/transactions.ts) |
| **4. Application / API Execution** | Sequential async executor mutates real Zustand store state, React Router route, active filter chips, highlighted rows, comparison drawer, and SQLite via Express REST endpoints. | [workflowExecutor.ts](client/src/engine/workflowExecutor.ts), [actionRegistry.ts](client/src/engine/actionRegistry.ts), [useAppStore.ts](client/src/store/useAppStore.ts) |
| **5. State Verification** | Runs each action's registered `postcondition` immediately after execution (e.g., verifying `store.filters.status === 'failed'` and every displayed row satisfies the filter). | [stateVerifier.ts](client/src/engine/stateVerifier.ts), [actionRegistry.ts](client/src/engine/actionRegistry.ts) |
| **6. Failure Handling** | Automatic single retry on transient failures (e.g., simulated `504` timeout), alternative fallback executor where defined (`explain_failure` local fallback), pre-workflow Zustand snapshot rollback on exhausted failures, and non-retrying clean cancellation for modals. | [workflowExecutor.ts](client/src/engine/workflowExecutor.ts), [DevToolsDrawer.tsx](client/src/components/DevToolsDrawer.tsx) |
| **7. Action History (Audit Trail)** | Every workflow run—completed, blocked, rolled back, cancelled, or clarified—persists to SQLite `audit_runs` with per-step permission/verification traces, timings, search/role/outcome/date filters, and 1-click **Replay**. | [audit.ts](server/src/routes/audit.ts), [AuditLogPage.tsx](client/src/pages/AuditLogPage.tsx) |

---

## 2. Mapping to Judging Criteria

| Criterion | Concrete Evidence in App & Code |
| :--- | :--- |
| **Technical Implementation** | Clean TypeScript monorepo (`shared/`, `server/`, `client/`), Zod-enforced LLM & API boundaries, parameterized SQLite queries, ESLint 9 (0 errors), and 37 passing Vitest tests across 8 test files. |
| **Innovation** | Replaces passive chat overlays with a compiler-like **Intent Kernel**: LLM proposes JSON only; deterministic code validates, checks RBAC, executes against live UI + DB state, and verifies postconditions. |
| **Problem Solving & Impact** | Solves multi-step ops friction (*"Find why payments failed today"*, *"Prepare last month's failed report"*, *"Compare TX-1001..1003"*) while preventing unauthorized refunds, prompt injections, and silent failures. |
| **User Experience (UX)** | Always-visible + `Ctrl/Cmd+K` Command Bar, Web Speech API voice input, 1-click Demo Scenarios, first-load onboarding hint, active filter chips, skeleton loaders, dark/light mode, and mobile-responsive timeline drawer. |
| **Scalability** | Plugin-ready `ACTION_REGISTRY`, shared `@intentos/shared` contract, configurable `GEMINI_MODEL`, cold-start handling, and Docker-free Render + Vercel/Netlify configs (`render.yaml`, `vercel.json`, `netlify.toml`). |
| **Presentation** | Comprehensive documentation: [README.md](README.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DEMO_SCRIPT.md](DEMO_SCRIPT.md), [DEPLOYMENT.md](DEPLOYMENT.md), [CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md), and [docs/screenshots/README.md](docs/screenshots/README.md). |
