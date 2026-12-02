# ALLO INNOWARE — Recurring Task Tracking, Pending Reports & Escalation Automation

A Google Sheets and Google Apps Script automation system for tracking recurring operational tasks (Daily, 7-day, 15-day, 30-day) with single-point employee updates, automated cycle rollovers, same-day manager alerts, manager acknowledgement tracking, and SLA-based leadership escalation.

---

## 1. Live System Links

- **Google Spreadsheet:** https://docs.google.com/spreadsheets/d/1XYkZYEXO7JUg7SwrrRL_EKOpFVxNqlom3w-JadU_beA/edit
- **Bound Apps Script:** https://script.google.com/d/1jTaEQVp3HjbqStAbnp6JWzhpSF2b2F2L1ZU9eLOqo6q8F8Wl9XDVGFGM/edit
- **Deployed Web App:**
  - **Operations Dashboard:** https://script.google.com/macros/s/AKfycbxoJOJBS-X1nc8T0R3FbJjvZ-NgrwGCBRuaEagaSkJzW0KlJfo-kVDjSKK8kbyWmam5/exec?action=dashboard
  - **1-Click Daily Check-In:** https://script.google.com/macros/s/AKfycbxoJOJBS-X1nc8T0R3FbJjvZ-NgrwGCBRuaEagaSkJzW0KlJfo-kVDjSKK8kbyWmam5/exec?action=checkin
  - **1-Click Manager Ack (Email Link):** `<WEB_APP_URL>?action=ack&cycleId=<CYCLE_ID>&token=<HMAC_TOKEN>`

---

## 2. Project Structure

```text
AiOperations/
├── .clasp.json                  # Bound Google Apps Script & Spreadsheet project IDs
├── .gitignore                   # Git ignore rules
├── package.json                 # Local test script (`npm test`)
├── README.md                    # Architecture, SLA logic, setup & test guide
├── src/
│   ├── appsscript.json          # Apps Script V8 manifest (Asia/Kolkata timezone, Web App config)
│   ├── Config.gs                # Sheet names, schemas, statuses, default tasks/settings, colors
│   ├── DateUtils.gs             # Timezone-safe date math, working-day checks, Cycle ID builder
│   ├── SheetRepository.gs       # Header-mapped Google Sheets I/O with LockService concurrency guard
│   ├── CycleService.gs          # Recurring cycle generation, status updates, and auto-rollover
│   ├── TaskService.gs           # Single-point completion, Ticket ID validation, verification status
│   ├── EscalationService.gs     # Same-day Manager Alerts, HMAC Ack, Leadership Escalations
│   ├── NotificationService.gs   # HTML email builder and MailApp dispatch
│   ├── SetupService.gs          # Workbook initializer (tabs, KPIs, chart, validations, protections)
│   ├── WebAppHandler.gs         # HTTP doGet & dashboard/check-in/ack handlers
│   ├── Dashboard.html           # Apps Script Web App Operations Dashboard UI
│   ├── DailyCheckIn.html        # Mobile-friendly 1-Click Daily WhatsApp Check-In UI
│   ├── AckPage.html             # Manager email acknowledgement confirmation UI
│   ├── TestSuite.gs             # Automated 8-test verification suite (`Test Report` sheet)
│   └── Main.gs                  # `onOpen` menu, `onEdit` single-point router, trigger installer
└── tests/
    ├── gas-mock.js              # In-memory Google Apps Script mock for offline verification
    └── run-local-tests.js       # Node.js verification runner (`npm test`)
```

---

## 3. Google Sheet Tabs & Design

1. **`Pending Tasks`** *(Employee Single-Point Operating View)*
   - Employees pick their name from the **`M5:N5` Employee Filter dropdown** (or row 7 AutoFilter) to view only their tasks in place, and can launch mobile check-in from **`O5` (`Open 1-Click Check-In`)**.
   - Employees enter `Ticket ID / Proof` (Portal tasks), check `Mark Done` (Daily tasks), or enter a WhatsApp update note directly in the blue columns without switching sheets.
   - `onEdit` automatically stamps `Completed By`, `Completed At`, `Verification Status`, appends to `Completion Log`, updates `Task Master` (`Next Due Date`), and refreshes `Manager Dashboard`.
   - Manager-only and internal SLA columns (`P:S`) are hidden on `Pending Tasks` to keep the employee interface clutter-free, and formula/system columns are protected with warning-only locks.
2. **`Manager Dashboard`**
   - Top KPI bar displays **Total Tasks**, **Pending / Due**, **Completed**, **Overdue**, **Escalated**, and **Completion %**.
   - Team Summary matrix shows employee-wise pending, overdue, escalated, acknowledged, and completed counts plus completion %.
   - Embedded **Employee-Wise Task Status** column chart visualizes workload and SLA health.
   - Attention Queue lists overdue/alerted/escalated tasks with `Manager Ack` checkboxes and `Manager Notes`.
3. **`Task Master`**
   - Configures `Daily Operations Update` (Daily, working days), `Portal Task A` (7 days), `Portal Task B` (15 days), and `Portal Task C` (30 days).
4. **`Completion Log`**
   - Immutable audit log recording `Cycle ID`, `Completed By`, `Completed At`, `Ticket ID / Proof`, `Completion Channel`, `Verification Status`, `SLA Status`, `Manager Alerted`, and `Manager Acknowledged`.
5. **`Escalation Log`**
   - Audit trail of `Manager Alert`, `Manager Acknowledged`, `Leadership Escalation`, and `Resolved After Alert` events.
6. **`Settings`**
   - Stores Manager/Leadership emails, working days (`Mon,Tue,Wed,Thu,Fri`), SLA delays, `EMAIL_NOTIFICATIONS_ENABLED`, `WEB_APP_URL`, and `TIMEZONE` (`Asia/Kolkata`).
7. **`Test Report`**
   - Live execution results (`PASS`/`FAIL` and observed evidence) for all 8 assignment test cases.

**Status Color Coding:**
- Dark Blue (`#1E3A8A` / `#0F172A`): Headers & banners
- Green: `Completed` / `Manager Acknowledged` / `On Track`
- Yellow: `Pending` / `Due Today`
- Red: `Overdue` / `Manager Alerted` / `Action Needed`
- Orange: `Escalated` / `Escalated to Leadership`

---

## 4. Daily Task Completion & Verification Method

Daily tasks (e.g., sharing an update in a WhatsApp group) do not produce a portal Ticket ID.

- **Employee Workflow (Minimum Effort):**
  1. Employee A shares the update in the WhatsApp group as usual.
  2. Employee A confirms completion in one click via the **1-Click Daily Check-In** Web App (`?action=checkin`) or by checking `Mark Done` in **`Pending Tasks`**.
- **Employee-Confirmed vs Independently Verified:**
  - Confirming via checkbox or 1-Click Check-In with a text note records `Verification Status` = **`Employee-Confirmed (Unverified)`**.
  - Providing an independent WhatsApp message permalink or verified tag (`https://wa.me/...`, `https://chat.whatsapp.com/...`, `wa-msg:`, or `[verified]`) records `Verification Status` = **`Independently Verified (WhatsApp Proof)`**.
  - Portal tasks record **`Portal Ticket ID Provided`**.

---

## 5. SLA & Escalation Timing Logic

| Stage | Timing | Condition | Action & Duplicate Prevention |
| :--- | :--- | :--- | :--- |
| **Due Cutoff** | `11:00` (Daily) / `17:00` (Portal) | Task still open past `Due Time` | Status updates to `Overdue`. |
| **Stage 1: Same-Day Manager Alert** | `Due Time + 1 hour` (`12:00` / `18:00`) | Open & `Manager Alert Sent At` blank | Sends 1 consolidated HTML email to Manager with a signed **Acknowledge** button; stamps `Manager Alert Sent At`. |
| **Manager Review** | Within `4 hours` (`MANAGER_ACK_SLA_HOURS`) | Manager clicks email link or checks `Manager Ack` | Stamps `Manager Ack At` and logs `Manager Acknowledged` in `Escalation Log`. |
| **Stage 2A: Unack Escalation** | `Alert Sent At + 4 hours` | Unacknowledged & still unresolved | Escalates to Leadership once; stamps `Escalated At`. |
| **Stage 2B: Unresolved Escalation** | `Alert Sent At + 4h` (Daily) / `+24h` (Portal) | Unresolved even after acknowledgement | Escalates to Leadership once; stamps `Escalated At`. |

Every cycle uses a deterministic `Cycle ID` (`<TaskID>_<YYYY-MM-DD>`), serialized writes via `LockService.getScriptLock()`, and timestamp/log guards so repeated trigger runs never create duplicate cycles, completion records, or alert emails.

---

## 6. Operating & Verification Commands

- **Inside Google Sheets (`AI Operations Tracker` menu):**
  - `Initialize / Reset Workbook` — Rebuilds/resets sheets, formulas, chart, formatting, and protections.
  - `Sync Pending Cycles Now` — Manually runs cycle rollover and status updates.
  - `Run SLA & Escalation Check` — Manually evaluates Stage 1 / Stage 2 SLAs.
  - `Install Automatic Triggers` — Schedules `runScheduledAutomation` every 30 minutes.
  - `Run All 8 Verification Tests` — Executes Tests 1–8 on the live sheet and updates **`Test Report`**.
- **Push Updates From This Folder (`clasp`):**
  ```bash
  clasp push -f
  ```
- **Run Offline Unit Verification:**
  ```bash
  npm test
  ```
