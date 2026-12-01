# SpendLy

**SpendLy** is a local-first, privacy-focused personal money tracker for Indian Rupee (INR) salary-cycle budgeting, built with **Expo SDK 58**, **React Native**, **Expo Router**, and **TypeScript**.

Designed around how monthly salaries actually work, SpendLy organizes your cash flow into salary cycles rather than arbitrary calendar months, protects your savings goals before calculating spendable budget, and keeps 100% of your financial data on your device.

---

## Key Features

- **Salary-Cycle Dashboard**: Track your live cycle balance, credits, debits, net savings, cycle day progress, and goal-protected spendable budget. Search transactions, filter by category or type, quick-tag untagged items, and add, edit, or delete transactions in responsive modal sheets.
- **Reports & Category Analytics**: Switch between **Salary Cycle** and **Calendar** (`Daily`, `Weekly`, `Monthly`, `Yearly`) scopes. Inspect interactive **SVG Donut** and **Stacked Bar** charts, monitor cycle budget health, and tap any category slice or time bar to drill down into the exact debit transactions.
- **Cycle History & Rollups**: View archived salary cycles with cumulative savings KPIs, a month-over-month grouped comparison chart (`Credits`, `Debits`, `Net Saved`), expense delta indicators, and an expandable balance-bridge detail sheet per cycle.
- **Goal-Aware Savings Planner**: Create and fund savings goals with automatic monthly set-aside calculation (`(target - saved) / monthsLeft`), track contribution history with undo support, and run an interactive **What-If Spend Impact Calculator** to see how an unplanned purchase delays each goal in days and months.
- **2-Input Bank & Salary Date SMS Sync**: Pick your Indian bank (13 built-in banks: SBI, HDFC, ICICI, Axis, Kotak, IDFC FIRST, PNB, BoB, Canara, Yes Bank, IndusInd, Federal, Union Bank) and your salary cycle start date. On an installed Android APK (powered by the `plugins/with-android-sms-reader.js` Expo config plugin), SpendLy requests local `READ_SMS` permission, scrapes matching bank SMS from that date forward, skips OTPs/declines, deduplicates, auto-tags via rules, and hydrates every screen—with bulk SMS paste and sample sync supported on web and iOS.
- **Settings, Auto-Tagging & SMS Playground**: Switch between **Light Pastel**, **Dark**, and **System** themes, manage bank SMS profiles, customize budget alert thresholds and sync intervals, create/filter auto-tagging rules, test single SMS parsing in the **Message Playground**, and export local JSON backups.

---

## Design System & Visual Architecture

SpendLy enforces strict token governance through [`src/constants/theme.ts`](src/constants/theme.ts) and the memoized [`useThemedStyles`](src/hooks/use-themed-styles.ts) hook—keeping feature screens free of hardcoded colors or ad-hoc style values:

- **Soft Pastel UI Surfaces**: Airy light-mode pastel surfaces (`heroSurface` lavender, `pastelSky`, `pastelMint`, `pastelPeach`, `pastelRose`, `pastelButter`) paired with a low-glare dark palette.
- **High-Contrast Financial Signals**: Rich, vibrant semantic tokens reserved strictly for **Credits** (`income`), **Debits** (`expense`), **Net Savings** (`savings`), **Warnings** (`warning`), and **Over-Budget Alerts** (`danger`).
- **Financial Typography**: Tabular numerals (`fontVariant: ['tabular-nums']`) on all INR amounts and percentages, Indian Rupee formatting (`₹1,25,000`), and responsive desktop sidebar (`>= 960px`) / mobile bottom-tab navigation.

---

## Architecture

```text
Screens & Components (src/app/, src/components/)
        │  reads & subscribes via reactive hooks
        ▼
Reactive Data Hooks (src/hooks/)
        │  all reads/writes pass through cache services
        ▼
In-Memory Cache + LRU + Subscriber Bus (src/cache/)
        │  exact key invalidation on writes
        ▼
Pure Domain Engine (src/domain/)  ◀──▶  Repository Layer (src/db/repositories/)
  • Salary cycles & rollups              • Native: expo-sqlite (WAL + migrations)
  • Goal math & delay impact             • Web: localStorage adapter (index.web.ts)
  • Report buckets & chart SVG math      • All money stored as integer paise
  • Bank SMS parser & rule matcher
```

### Monetary Precision
All monetary values are stored and computed in **integer paise** (`1 INR = 100 paise`) across SQLite, cache, and domain calculations to prevent floating-point drift. Conversion to rupees happens strictly at the UI boundary via `paiseToRupees()` and `<Money />`.

---

## Project Structure

```text
src/
├── app/                     # Expo Router screens & layouts
│   ├── _layout.tsx          # Root ErrorBoundary, ThemeProvider, DatabaseGate, Stack
│   ├── settings.tsx         # Appearance, banks, alerts, rules, SMS playground, backup
│   └── (tabs)/
│       ├── _layout.tsx      # Adaptive tab navigator (NativeTabs / Web sidebar+tabs)
│       ├── index.tsx        # Dashboard (balance, cycle progress, search, transactions)
│       ├── reports.tsx      # Reports (cycle/calendar scope, Donut, StackedBar, drilldown)
│       ├── history.tsx      # Archived cycles, MoM trend chart, balance bridge sheet
│       └── goals.tsx        # Savings goals, What-If spend delay simulator, contributions
├── cache/                   # In-memory store, LRU cache, subscriber bus, cached services
├── components/              # Reusable UI primitives, charts, dashboard & goal sheets
├── constants/theme.ts       # Centralized Colors, Typography, Spacing, Radius, ControlSize
├── db/                      # SQLite schema, migrations, seed, repositories, web adapter
├── domain/                  # Pure TypeScript business logic & Jest test suites
└── hooks/                   # Theme context, themed styles, cache-backed screen hooks
```

---

## Prerequisites

- **Node.js** `20+` and **npm** `10+`
- For Android / iOS native builds: **EAS CLI** (`npx eas-cli@latest`) or Android Studio / Xcode

---

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start the Expo development server**:
   ```bash
   npx expo start
   ```
   - Press `w` to open on **Web**
   - Press `a` for **Android** (requires a development build for native SQLite / notifications)
   - Press `i` for **iOS Simulator**

3. **Run the full verification suite** (TypeScript + ESLint + Jest):
   ```bash
   npm run validate
   ```

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm start` | Launch Expo Metro dev server |
| `npm run web` | Start Expo in web mode |
| `npm run android` | Run native Android build locally |
| `npm run ios` | Run native iOS build locally |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run lint` | Run Expo ESLint rules (`expo lint`) |
| `npm test` | Run all Jest unit tests (domain + cache layers) |
| `npm run validate` | Run `typecheck`, `lint`, and `test` in sequence |
| `npm run build:web` | Export a production static Web bundle to `dist/` |

---

## Production & EAS Release Builds

SpendLy is configured for Expo owner **`rupa4789`** (`app.json`) and ships with [`eas.json`](eas.json) preconfigured for three release channels:

1. **Log in and link the project once** (under `@rupa4789`):
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```

2. **Build & install**:
- **Preview Build** (installable Android APK with on-device `READ_SMS` inbox scraping):
  ```bash
  npx eas-cli@latest build --profile preview --platform android
  ```
- **Development Build** (internal device testing with Expo Dev Client + native modules):
  ```bash
  npx eas-cli@latest build --profile development --platform android
  ```
- **Production Build** (Play Store AAB / App Store IPA with `autoIncrement`):
  ```bash
  npx eas-cli@latest build --profile production --platform all
  ```
- **Production Static Web Export**:
  ```bash
  npm run build:web
  ```

---

## Privacy & Security Model

- **100% On-Device Storage**: Transactions, rules, goals, and cycle summaries are stored locally in SQLite (native) or `localStorage` (web preview). No financial telemetry, account numbers, or SMS bodies leave the device.
- **Automatic Cycle Rollup**: At the end of a salary cycle, raw transactions roll up into immutable `cycle_summaries` so historical reports stay fast and storage stays compact.
- **Portable Backups**: Export your complete local database as a clean JSON snapshot anytime from **Settings -> Local Data & Privacy**.

---

## License

Licensed under the terms in [`LICENSE`](LICENSE).
