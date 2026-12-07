# BizIntel AI

BizIntel AI turns CSV and Excel files into sales, inventory, and payment reports. People create their own account with a username and password. Each account starts with an empty dashboard. Upload a spreadsheet, analyze it, then save the report to open it from **Dashboard** or **Saved reports**. Forecasting runs in Python. The app has no external AI APIs or payment processing.

## Run on an Apple Silicon Mac

Use Node.js 22.12 or later and Python 3.12 or later. Check your versions in Terminal.

```sh
uname -m
node --version
npm --version
python3 --version
```

If you already have Homebrew and need a compatible version, run the commands below. Run the `export` line in each new tab if you rely on these Homebrew versions.

```sh
brew install node@22 python@3.13
export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/opt/python@3.13/libexec/bin:$PATH"
```

### Build and run from one Terminal tab

```sh
cd "/Users/jimilinamdar/Documents/Codex/2026-12-07/referenced-chatgpt-conversation-this-is-an/outputs/bizintel-ai/frontend"
npm ci
npm run build

cd "/Users/jimilinamdar/Documents/Codex/2026-12-07/referenced-chatgpt-conversation-this-is-an/outputs/bizintel-ai/backend"
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m app.release
```

Open [Create account](http://127.0.0.1:8080/signup) to set up your first local account. Then sign out and use [Sign in](http://127.0.0.1:8080/signin) to return. The local release listens on your Mac only. Press **Control–C** to stop it. After frontend changes, rebuild and restart the release.

### Run with automatic updates while editing

Start FastAPI in one tab.

```sh
cd "/Users/jimilinamdar/Documents/Codex/2026-12-07/referenced-chatgpt-conversation-this-is-an/outputs/bizintel-ai/backend"
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Start React in a second tab with **Command–T**.

```sh
cd "/Users/jimilinamdar/Documents/Codex/2026-12-07/referenced-chatgpt-conversation-this-is-an/outputs/bizintel-ai/frontend"
npm run dev
```

Open [the development app](http://127.0.0.1:5173/). Vite forwards API requests to FastAPI on port 8000. Both tabs must stay open.

## Spreadsheet formats

Use comma-separated UTF-8 CSV or Excel `.xlsx`. The first Excel worksheet is used. Files can have up to 2 MB, 5,000 rows below the header including blank rows, and 50 columns. The first row needs unique column names. The importer trims surrounding spaces and skips blank rows. Excel formulas use the last saved result when one is available.

| Report | Required columns |
| --- | --- |
| Sales | `date, product, channel, units, revenue, cost` |
| Inventory | `sku, product, on_hand, reorder_point, unit_cost` |
| Payments | `invoice_id, customer, due_date, amount, paid_amount` |

Use dates in `YYYY-MM-DD` format or date cells in Excel. Use non-negative whole numbers for units and quantities, and non-negative plain numbers with up to two decimal places for amounts. Amounts and counts support up to nine digits before the decimal point. Use one currency per file. The currency picker formats the values in INR or USD and does not convert amounts.

- **Sales** uses the full file to calculate revenue, cost, gross profit, margin, and units. Enter the total revenue and cost for each row. A revenue forecast uses 6–24 consecutive months of complete historical records and checks a linear trend against repeating the last month. It forecasts the three months after the last month in the file.
- **Inventory** expects one row per SKU. Zero quantity is out of stock. Positive stock at or below its reorder point is low stock. Stock value uses quantity times unit cost.
- **Payments** expects one row per invoice. Record paid amounts through the selected as-of date. An unpaid balance becomes overdue the day after the due date.

Use **Save report** and **Show on my dashboard** to keep and display a report. SQLite stores the report snapshot, its filename, and the selected currency. The original spreadsheet is processed in memory. The dashboard remembers its last viewed report for that account in that browser. Reports saved in the old single-workspace version are kept separately in the SQLite file and are not assigned to a new user. The default local database is `backend/data/bizintel.sqlite3`, which is excluded from Git.

## Host the site

The container runs in hosted mode and requires an HTTPS origin. Anyone can create a username and password. Sign-in is required to upload data or access reports, and every saved report belongs to the account that created it. Sessions expire after eight hours. Use one server process and one instance on a persistent SQLite volume.

Accounts currently use usernames instead of email. Password recovery and subscription billing are not configured. Keep the service in testing until those customer workflows are ready.

### Render

1. Put the project in a Git repository with `Dockerfile` and `render.yaml` at its root. Keep private spreadsheets, SQLite files, and credentials out of the repository.
2. In a connected Render workspace, create a Blueprint using the repository. The Blueprint specifies one Free Docker web service for testing. Render supplies the service's HTTPS URL by default. Set `BIZINTEL_ORIGIN` to the exact HTTPS URL when using a custom domain.
3. Open the deployed site, select **Create account**, and create a test account. Verify that Dashboard starts empty. Save a report, sign out, then sign up with a second username. The second account should have an empty Dashboard and no access to the first account's saved link.
4. Set up persistent storage before accepting customers or saving reports you need to keep. Render Free can lose the SQLite file, including accounts and reports, when the instance restarts or redeploys. Render supports persistent disks on paid services. If you choose a disk, mount a writable directory for user ID `10001` and set `BIZINTEL_DB_PATH` to a file inside it. [Render Blueprint setup](https://render.com/docs/blueprint-spec) · [Persistent disks](https://render.com/docs/disks)

For another Docker host, terminate HTTPS at your reverse proxy, set `BIZINTEL_ORIGIN` to the public HTTPS URL, and mount a writable persistent volume at `/var/lib/bizintel`. The internal health endpoint is `/api/health`. The frontend and API share the same origin.

## Run the checks

```sh
cd "/Users/jimilinamdar/Documents/Codex/2026-12-07/referenced-chatgpt-conversation-this-is-an/outputs/bizintel-ai/backend"
.venv/bin/python -m pytest -q

cd "/Users/jimilinamdar/Documents/Codex/2026-12-07/referenced-chatgpt-conversation-this-is-an/outputs/bizintel-ai/frontend"
npm test
npm run build
```

The checks cover spreadsheet parsing, calculations, persistence, account creation, sign-in, private report access across separate accounts, and sign-out. The built frontend is written to `frontend/dist/`.

## Use Netlify for the website

Keep the existing Render service for FastAPI and SQLite. Import the GitHub repository in Netlify and select the branch containing `netlify.toml`. In Netlify's environment settings, set `BIZINTEL_API_ORIGIN` to the exact HTTPS address of the Render service, with no path. Give it Functions scope if Netlify shows a scope selector. Deploy the site and test signup, sign-out, uploads, and opening a saved report from its Netlify URL. The two addresses have separate browser sessions and use the same account database. Render's storage and service limits still apply.
