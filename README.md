# Allo Innoware — Recurring Task Tracking, Pending Reports & Escalation System

A clean, modular Google Sheets + Google Apps Script system for managing recurring operational tasks (Daily, 7-day, 15-day, 30-day) with single-point employee updates, automated cycle rollovers, same-day manager alerts, manager acknowledgement tracking, and SLA-based leadership escalation.

---

## 1. Architecture & File Structure

Each responsibility lives in its own focused module under `src/`:

| File | Responsibility |
| :--- | :--- |
| `src/Config.gs` | Sheet names, column schemas, status constants, default tasks/settings, and UI theme palette. |
| `src/DateUtils.gs` | Timezone-safe date math, working-day checks, next-due calculations, and `Cycle ID` generation. |
| `src/SheetRepository.gs` | Header-mapped Google Sheets read/write helpers and `LockService` concurrency guard. |
| `src/CycleService.gs` | Recurring cycle generation, idempotent rollover, status evaluation, and archiving. |
| `src/TaskService.gs` | Single-point completion logic, Ticket ID validation, Daily check-in proof handling, and `Completion Log` writes. |
| `src/EscalationService.gs` | SLA timer engine (Same-Day Manager Alert, Manager Ack tracking, Leadership Escalation) and HMAC Ack tokens. |
| `src/NotificationService.gs` | HTML email rendering and `MailApp` dispatch with safe dry-run mode. |
| `src/WebAppHandler.gs` | HTTP `doGet` handler for 1-Click Manager Acknowledge (`?action=ack`) and 1-Click Daily Check-In (`?action=checkin`). |
| `src/DailyCheckIn.html` | Mobile-friendly 1-click UI for confirming WhatsApp daily updates. |
| `src/AckPage.html` | Clean confirmation page rendered when a manager clicks "Acknowledge" from an alert email. |
| `src/SetupService.gs` | One-click workbook builder (creates tabs, KPI formulas, validations, filters, and conditional formatting). |
| `src/TestSuite.gs` | Automated end-to-end verification suite covering Tests 1–8 directly inside Google Sheets. |
| `src/Main.gs` | Custom menu (`Allo Ops Tracker`), `onEdit` single-point router, and scheduled trigger installer. |
| `tests/run-local-tests.js` | Node.js local verification harness (`npm test`) exercising all `.gs` modules. |

---

## 2. Google Sheet Tabs

1. **`Pending Tasks`** *(Primary Employee Operating View)*
   - Employees filter by **Assigned To** using the built-in table filter.
   - **Single-point completion**: Enter `Ticket ID / Proof` (for Portal tasks) or check `Mark Done` (for Daily tasks) directly in the highlighted blue columns.
   - Automatically updates `Status`, `Completed By`, `Completed At`, writes to `Completion Log`, and schedules `Next Due Date` in `Task Master`.
2. **`Manager Dashboard`**
   - Top section uses live `COUNTIFS` / `COUNTIF` formulas to show every team member's `Due Today`, `Overdue`, `Escalated`, and `Completed` counts at a glance.
   - Bottom section lists all overdue/alerted/escalated items with a `Manager Ack` checkbox and `Manager Notes` column.
3. **`Task Master`**
   - Master registry of recurring tasks (`Daily Operations Update`, `Portal Task A`, `Portal Task B`, `Portal Task C`), frequencies, due times, proof rules, and SLA delays.
4. **`Completion Log`**
   - Immutable audit trail of every closed cycle (`Cycle ID`, `Completed By`, `Completed At`, `Ticket ID / Proof`, `SLA Status`, `Manager Alerted`, `Manager Acknowledged`).
5. **`Escalation Log`**
   - Audit trail of every `Manager Alert`, `Manager Acknowledged`, `Leadership Escalation`, and `Resolved After Alert` event.
6. **`Settings`**
   - Editable configuration for Manager/Leadership emails, working days, SLA windows, Web App URL, and `EMAIL_NOTIFICATIONS_ENABLED`.

---

## 3. Proposed Daily Task Completion Method (No Ticket ID)

**Problem:** Daily operational updates (e.g., sharing a status update in a WhatsApp group) do not naturally produce a portal Ticket ID. Furthermore, Meta's official WhatsApp Cloud API does not allow bots to read standard group chats, and unofficial scrapers risk account bans.

**Solution (Zero Cost, Minimum Friction):**
1. **Standard Action:** Employee A posts the daily update in the team WhatsApp group as usual.
2. **1-Click Confirmation (2 options, zero duplicate data entry):**
   - **Option A (Mobile — Recommended):** Tap the **1-Click Daily Check-In** Web App link pinned in the WhatsApp group description. It pre-selects today's `Daily Operations Update` and records completion (plus an optional 1-line summary) in one tap.
   - **Option B (Desktop Sheet):** Check the `Mark Done` checkbox on `Pending Tasks`. The system automatically fills `"WhatsApp update confirmed (<timestamp>)"`, closes today's cycle, and schedules the next working day.

---

## 4. SLA & Escalation Timing Logic (Test 7)

| Stage | Trigger Timing | Condition | Action & Anti-Spam Rule |
| :--- | :--- | :--- | :--- |
| **Cutoff** | Task `Due Time` (e.g., `11:00` Daily, `17:00` Portal) | Not completed by `Due Time` | Status turns `Overdue`. |
| **Stage 1: Same-Day Manager Alert** | `Due Time + 1 hour` (`12:00` Daily / `18:00` Portal) | Still open & `Manager Alert Sent At` is blank | Sends 1 consolidated HTML email to Manager with 1-click **Acknowledge** button. Stamps `Manager Alert Sent At` so it never repeats for that cycle. |
| **Manager Review** | Within `4 hours` of alert (`MANAGER_ACK_SLA_HOURS`) | Manager clicks email **Acknowledge** or checks `Manager Ack` | Logs `Manager Acknowledged` timestamp + reviewer in `Escalation Log`. |
| **Stage 2A: Unack Escalation** | `Alert Sent At + 4 hours` | Manager has **not** acknowledged AND task is still open | Escalates to Leadership (`Escalated At` stamped once per cycle). |
| **Stage 2B: Unresolved Escalation** | `Alert Sent At + 4h` (Daily) or `+ 24h` (7/15/30-day) | Task still unresolved even if Manager acknowledged | Escalates to Leadership (`Escalated At` stamped once per cycle). |

**Why this timing works:**
- The **1-hour buffer** after cutoff avoids false-positive alerts when an employee is wrapping up a few minutes late, while ensuring the manager receives the alert **on the same working day**.
- The **4-hour Manager Ack SLA** catches silent misses where neither employee nor manager noticed the alert.
- The **24-hour resolution window** for multi-day portal tasks gives external ticket workflows time to settle before involving leadership, whereas **Daily tasks escalate same-day (+4h)** so daily ops blockers don't carry into tomorrow.
- **Zero Duplicate Guarantee:** Every cycle uses a deterministic key (`<TaskID>_<YYYY-MM-DD>`), guarded by `LockService` and timestamp checks (`Manager Alert Sent At`, `Manager Ack At`, `Escalated At`, and `Completion Log` uniqueness).

---

## 5. Setup Instructions (Google Sheets)

### Option A — Deploy with `clasp`
1. Create a new Google Sheet and open **Extensions → Apps Script** to copy its Script ID from **Project Settings**.
2. Copy `.clasp.json.example` to `.clasp.json` and paste your `scriptId`.
3. Run `clasp push` (with `rootDir` set to `src`).

### Option B — Manual Copy-Paste (No CLI needed)
1. Create a blank Google Sheet.
2. Open **Extensions → Apps Script**.
3. Create matching script/HTML files for every file in `src/` (and enable `appsscript.json` under Project Settings → Show `"appsscript.json"` manifest file).
4. Save and reload the Google Sheet.

### First-Time Initialization
1. From the sheet menu, click **Allo Ops Tracker → Initialize / Reset Workbook**.
2. Update `MANAGER_EMAIL`, `LEADERSHIP_EMAIL`, and team emails in **`Settings`** and **`Task Master`**.
3. Click **Allo Ops Tracker → Install Automatic Triggers** to activate the 30-minute SLA & cycle sync job.
4. *(Optional for 1-Click Email Ack & Mobile Check-In)* Click **Deploy → New deployment → Web app** (`Execute as: Me`, `Who has access: Anyone`), then paste the Web App URL into `Settings -> WEB_APP_URL`.

---

## 6. Interactive Operations Dashboard (Live Demo)

You can inspect and demonstrate the entire workflow locally in a browser using the built-in dashboard (powered by the exact `src/*.gs` modules via a lightweight Apps Script browser runtime):

```bash
npm run dashboard
```

Then open `http://127.0.0.1:4173/dashboard/` (or open `dashboard/index.html` directly). From the dashboard you can:
- Complete Portal tasks with a Ticket ID or complete the Daily task via **1-Click WA Done** from a single view.
- Advance the simulated clock (`+1h`, `+4h`, `+1d`, `+7d`) to trigger same-day Manager Alerts, Manager Acknowledgements, Leadership Escalations, and next-cycle spawning.
- Inspect the live HTML emails generated by `NotificationService.gs` and click **Acknowledge** directly inside the email preview.
- Run all 8 verification tests from the **8-Test Suite** tab.

---

## 7. Running Verification Tests (Tests 1–8)

- **Inside Google Sheets:** Click **Allo Ops Tracker → Run All 8 Verification Tests**. Results appear in the **`Test Report`** sheet.
- **Locally in Node.js:**
  ```bash
  npm test
  ```
