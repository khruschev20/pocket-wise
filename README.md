# Pocketwise — Personal Budget

Pocketwise is a responsive, local-first personal budgeting website. It is designed to run as a static site on GitHub Pages, with optional Supabase cloud backup and restore.

## Included features

- Overview dashboard with monthly income, expenses, net cash flow, savings rate, six-month cash-flow bars and recent transactions.
- Income and expense transactions with search, filters, edit and delete.
- Month-specific category budgets with spending progress and overspend warnings.
- Savings goals with target dates and contribution tracking.
- Debt manager with original/current balances, APR and minimum payments. A recorded repayment also creates an expense transaction.
- Recurring income/expenses with weekly, fortnightly, monthly, quarterly and yearly schedules. Due entries are only created when you press **Process due items**.
- Reports by month, category breakdown and CSV exports.
- CSV statement import with editable column mapping, signed amount or debit/credit support, basic merchant categorisation and duplicate detection.
- JSON backup and restore.
- Custom income and expense categories.
- Optional Supabase account sign-in and one-record-per-user cloud backup/restore protected by Row Level Security.
- Responsive mobile layout and an installable/offline app shell (PWA).

## Run it locally

The app is static HTML/CSS/JavaScript. You can open `index.html` directly for most local use. For service-worker/PWA testing, use a local web server. For example, with Python installed:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

The Supabase client is loaded from jsDelivr, so cloud sync requires an internet connection. Local budgeting and saved data continue to work without Supabase. The fonts also have system fallbacks.

## Publish on GitHub Pages

1. Create a new GitHub repository, for example `pocketwise-budget`.
2. Upload **all files and folders** from this project. Keep `index.html` in the repository root and keep the `supabase` and `assets` folders in place.
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select the `main` branch and `/ (root)`, then save.
6. Wait for GitHub Pages to publish the site. The address will look like `https://YOUR-USERNAME.github.io/pocketwise-budget/`.
7. Open the site on your phone and use your browser's **Add to Home Screen** / **Install app** option if available.

The included relative paths and manifest are configured to work when the site is published from a repository subfolder, not only from a custom domain.

## First use

1. Open the site and add your income and expenses.
2. Create a monthly budget for categories you want to control.
3. Add savings goals and debts as needed.
4. Add recurring rules for salary, rent, insurance or subscriptions. Use **Process due items** when you want due rules to create transactions.
5. Export a JSON backup from **Settings & data** regularly.

### Importing a Capitec or other bank CSV

1. Export your statement from your bank as CSV (not PDF).
2. Go to **Transactions → Import CSV** or use **Import statement** on the dashboard.
3. Choose the CSV file.
4. Map the date and description columns. Map either one signed amount column (negative for money out, positive for money in), or separate debit and credit columns.
5. Review the preview and import. The import checks for likely duplicates using date, description, amount and type.

Bank CSV headings and date formats can change. Always review the mapping and check a few imported transactions against your original statement. PDF parsing is not included in this version.

## Optional Supabase cloud sync

Supabase is optional. Without it, Pocketwise stores data in the browser's local storage.

1. Create a Supabase project.
2. Open the project's **SQL Editor**.
3. Open `supabase/schema.sql` from this project, copy its contents into the SQL Editor and run it.
4. In your Supabase project's API settings, copy the **Project URL** and the **publishable key** (or legacy anon key). Do **not** use the `service_role` key.
5. In Pocketwise, open **Settings & data → Optional cloud sync**. Paste the URL and publishable/anon key, then choose **Save connection**.
6. Enter your email and password and choose **Create account** or **Sign in**. If email confirmation is enabled in Supabase, follow the confirmation email before signing in.
7. Use **Back up to cloud** to upload this device's data, or **Restore from cloud** to replace this device's data with the saved cloud backup.

Cloud sync is deliberately explicit rather than automatic. It avoids silently overwriting local changes. A cloud restore replaces local data, so download a JSON backup first.

### Supabase security notes

- The SQL enables Row Level Security and gives authenticated users access only to the row whose `user_id` matches their Supabase user ID.
- The browser app uses only the public publishable/anon key. The service-role key must never be placed in browser code or GitHub.
- The cloud table stores the user's budget dataset as JSON. Anyone who can sign into your Supabase account can access that account's cloud backup.
- This is a personal budgeting tool, not a bank-grade accounting system. Do not store bank passwords, PINs, card numbers or other banking credentials in notes.

## Privacy and data storage

- **Local mode:** Transactions and other records are stored in the browser's local storage on the current browser profile/device. They are not committed to GitHub and are not sent to a server by the budgeting features.
- **Cloud mode:** When you explicitly choose Back up to cloud, the finance dataset is sent to your Supabase project. Supabase authentication and Row Level Security protect the account's row.
- Local browser storage is not encrypted by this app. Use a password-protected device/profile and keep backups in a secure location.
- Clearing browser site data can remove local records. Export a JSON backup before changing devices or clearing browser storage.
- Cloud sync is a manual backup/restore workflow, not a live merge. For a new device, sign in and restore the cloud backup.

## Technical notes

- No build step or framework is required.
- All financial calculations run in the browser.
- The app uses ZAR as its default currency. The currency display can be changed in Settings; changing the currency symbol does not convert existing amounts.
- The offline service worker caches the app shell after its first successful visit. The first visit and Supabase actions require connectivity.
- CSV import supports comma-, semicolon- and tab-delimited text with quoted fields. It does not parse bank PDF statements.

## Suggested next improvements

For a later iteration, useful upgrades would be a guided Capitec-specific import preset based on a real anonymised sample CSV, recurring transaction reminders, multi-device conflict-aware merge, and optional encrypted local backup. The current app provides a general column mapper rather than assuming every bank export has the same layout.
