# Screenshot Capture Plan (`docs/screenshots/`)

Capture these **6 screenshots** at `1366×768` (or `1440×900`) before submitting to the hackathon portal:

1. **`01-dashboard-overview.png`**
   - **Page / State:** Dashboard (`Admin` role, Dark mode).
   - **Action:** Fresh load showing KPI cards, 14-day settlement chart, failure breakdown chart, Onboarding Banner, and Demo Scenarios strip.
   - **Must show:** Header Command Bar (`Ctrl+K`), Role Switcher, and clean chart layout.

2. **`02-failure-analysis-transactions.png`**
   - **Page / State:** Transactions page after clicking **`1. Why payments failed today`**.
   - **Action:** Wait ~1s for all 3 timeline steps to turn green (`verified`).
   - **Must show:** Active Filter Chips (`Status: failed`, `Date: today`), Root-Cause Failure Analysis card (`BANK_TIMEOUT`), rose-highlighted rows, and Workflow Timeline showing `"Interpreted by rule-based fallback"` (or `"Interpreted by Gemini"`).

3. **`03-compare-drawer.png`**
   - **Page / State:** After clicking **`3. Compare TX-1001/02/03`**.
   - **Must show:** Side-by-Side Comparison modal open with `TX-1001` (`success`), `TX-1002` (`BANK_TIMEOUT`, 5420ms latency), and `TX-1003` (`FRAUD_SUSPECTED`, risk score 91).

4. **`04-rbac-viewer-block.png`**
   - **Page / State:** After clicking **`4. Viewer Refund (RBAC Block)`**.
   - **Must show:** Header `Active Role: Viewer`, Workflow Timeline step 1 in amber **Blocked (RBAC)** state with *"Issuing refunds requires Admin role (current role: Viewer)."*

5. **`05-clarification-and-retry-recovery.png`**
   - **Page / State:** Either after clicking **`5. Ambiguous: "bad ones"`** (showing sky-blue clickable clarification options) OR after **`6. Timeout + Retry Recovery`** (showing `"Transient error encountered — retried automatically"` + green verified recovery). *(Tip: capture `05a-clarification.png` and `05b-retry-recovery.png` if your submission allows more than 6 images.)*

6. **`06-audit-log-light-mode.png`**
   - **Page / State:** **Audit Log** page toggled to **Light Mode** (`Sun` icon), with 1 expanded run showing per-step permissions, verifications, timings, and the **Replay** button.
