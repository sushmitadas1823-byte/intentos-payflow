# PayFlow IntentOS — System Architecture

## Design Philosophy
IntentOS treats natural language as an **untrusted proposal** that must pass through deterministic compiler-like stages before touching real application state or persistent storage:

1. **LLM proposes, deterministic code dispatches**: Gemini only converts text into JSON (`intent`, `entities`, `confidence`, `proposedPlan`). It never executes code or holds database/API permissions.
2. **Every action is contract-checked**: Schema-validated (Zod), permission-checked (RBAC), precondition-checked, executed deterministically, postcondition-verified, and logged to SQLite.
3. **Graceful degradation**: If Gemini is offline, rate-limited, or outputs malformed JSON, a deterministic rule-based parser handles the request identically.

---

## Pipeline Diagram

```mermaid
flowchart LR
    U["User Input (Command Bar / Voice)"] --> SAN["Sanitizer & Rate Limiter"]
    SAN --> INT{"Intent Interpreter"}
    INT -->|"GEMINI_API_KEY set"| GEM["Gemini 3.8 Flash (Strict JSON)"]
    GEM -->|"Timeout / Invalid / Offline"| RULE["Deterministic Rule Parser"]
    INT -->|"No Key / Dev Toggle"| RULE
    GEM --> CONF{"Confidence & Entities OK?"}
    RULE --> CONF
    CONF -->|"Low / Missing"| CLAR["Clarification Options UI"]
    CONF -->|"High"| PLAN["Workflow Planner (Shortest Valid Path + Zod)"]
    PLAN --> SNAP["Capture Zustand Snapshot"]
    SNAP --> PERM{"RBAC Permission Validator"}
    PERM -->|"Denied"| BLK["Block Step + Explain + Audit"]
    PERM -->|"Allowed"| EXEC["Execute (Zustand + REST API)"]
    EXEC --> VER{"State Verifier (Postcondition)"}
    VER -->|"Pass"| NEXT["Next Step -> Audit Log"]
    VER -->|"Fail"| REC{"Retry Once / Alt Path?"}
    REC -->|"Recovered"| NEXT
    REC -->|"Exhausted"| RB["Restore Snapshot + Prompt User"]
    NEXT --> AUD[("SQLite Audit Trail")]
    BLK --> AUD
    RB --> AUD
```

---

## Module Explanations (In Plain Language)

| Module | Location | Responsibility |
| :--- | :--- | :--- |
| **Shared Contracts** | `shared/src/` | Single source of truth for TypeScript types, Zod action parameter schemas, the Role Permission Matrix (`Admin` / `Analyst` / `Viewer`), and the offline `parseIntentRuleBased` parser. |
| **Action Registry** | `client/src/engine/actionRegistry.ts` | A typed catalog of the 10 actions PayFlow supports. Every action defines its input schema, required permission, preconditions, primary executor, optional alternative fallback executor, and postcondition check. |
| **Intent Interpreter** | `server/src/services/geminiParser.ts` + `shared/src/ruleParser.ts` | Converts user text into `{ intent, entities, confidence, needsClarification, proposedPlan }`. Gemini output is strictly parsed through Zod before reaching the client. |
| **Workflow Planner** | `client/src/engine/workflowPlanner.ts` | Validates all plan steps against the Action Registry and optimizes the path (e.g., skipping `navigate('transactions')` if already there, or auto-inserting it before `set_filter` if needed). |
| **Permission Validator** | `client/src/engine/permissionValidator.ts` + `server/src/routes/` | Checks every step against the active role before execution and also enforces RBAC server-side on mutating endpoints (`/refund`, `/reports`). Denied steps produce plain-language reasons. |
| **Zustand Store** | `client/src/store/useAppStore.ts` | Holds live UI state (route, filters, transactions, selections, comparison items, failure analysis) and provides `captureSnapshot()` / `restoreSnapshot()` for rollback. |
| **Executor & State Verifier** | `client/src/engine/workflowExecutor.ts` + `stateVerifier.ts` | Runs steps sequentially so the user sees the dashboard animate in real time. After each step, runs the action's postcondition against the live store; on failure, retries once, tries any alternative path, or rolls back to the snapshot. |
| **SQLite Database & Audit Trail** | `server/src/db/` + `server/src/routes/audit.ts` | Persists 60 customers, 600 transactions, generated CSV reports, and every workflow's full execution & verification trace (`audit_runs`). |

---

## Key Design Decisions & Trade-Offs

1. **Server-side Gemini + Shared Rule-Based Fallback:** Keeps `GEMINI_API_KEY` off the browser and centralizes rate limiting, while allowing instant offline execution via `@intentos/shared` if the LLM or network fails. *Trade-off:* Rule-based fallback covers known patterns reliably, whereas unseen phrasings rely on Gemini or trigger clarification.
2. **Zustand over Context/Redux:** The non-React `workflowExecutor` and `stateVerifier` can read synchronous state (`useAppStore.getState()`) immediately after each async step without hook closure staleness.
3. **UI Snapshot Rollback + Confirmation Gate for DB Writes:** 9 of 10 actions are read/navigation/UI mutations that roll back cleanly via Zustand snapshots; destructive DB mutations (`refund_transaction`) require explicit modal confirmation *before* committing to SQLite.
4. **SQLite (`better-sqlite3`) over External DB:** Zero-config persistence, single-file deployment on Render, and deterministic seeding—while keeping SQL cleanly structured for future PostgreSQL migration.

---

## Scaling Beyond the Hackathon
- **More Actions (10 → 200+):** Organize actions into domain packs (`payments`, `risk`, `compliance`) and use graph search (BFS/Dijkstra over precondition/postcondition capabilities) for shortest-path planning.
- **Plugin-Style Action Registry:** Expose a declarative `ActionManifest` registration API so new teams can register schemas, permissions, executors, and postconditions without editing core planner code.
- **Multi-User & Multi-Tenant:** Swap the demo header role switcher for OIDC/JWT auth, enforce `tenant_id` Row-Level Security in PostgreSQL, and stream audit records to an immutable append-only warehouse.

## Known Limits
- Single-tenant demo dataset (600 seeded transactions) without real payment processor webhooks.
- Web Speech API voice input depends on browser support (Chromium-based browsers).
- Ephemeral filesystem hosts (like Render free tier) re-seed SQLite on cold container restarts.
