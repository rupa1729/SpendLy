# SpendLy Money Tracker Plan

## Top-Level Overview

**Goal:** A personal, Android-only money tracker (sideloaded, not published). It builds a salary-cycle budget from bank SMS and bank notifications, auto-tags spends, shows vibrant dashboards and reports, keeps monthly history, and nudges when spending threatens savings goals.

**Out of scope:** Play Store publishing or policy compliance, iOS native support, cloud sync, multi-user support.

**Existing project state (verified):**
- Expo SDK 58 (`expo ~58.0.26`), React Native 0.88.1, React 19.3, Expo Router with `NativeTabs` ([`src/components/app-tabs.tsx`](src/components/app-tabs.tsx)).
- Starter template screens only: [`src/app/index.tsx`](src/app/index.tsx), [`src/app/explore.tsx`](src/app/explore.tsx).
- Theme tokens in [`src/constants/theme.ts`](src/constants/theme.ts). Themed primitives in [`src/components/themed-text.tsx`](src/components/themed-text.tsx) and [`src/components/themed-view.tsx`](src/components/themed-view.tsx).
- [`app.json`](app.json) has typed routes and the React Compiler enabled. There are no `android/` or `ios/` directories, so native config goes through config plugins (Continuous Native Generation).
- No SQLite, notifications, charts or dev-client dependencies are installed yet.

**Confirmed decisions:**
| Topic | Decision |
|---|---|
| Platform | Android only. Needs a development build because of the Kotlin native module (Expo Modules API). Expo Go won't work. |
| Storage | `expo-sqlite` with a small typed data layer. SQLite is the single source of truth. |
| In-memory cache | A read-through, in-memory cache sits between the repositories and the UI so screens don't hit the DB on every render or tab switch. Details in the "Caching design" section and sub-task 3. |
| Data survival | Month-end eviction of raw transactions. Auto-exported JSON backup to a user-chosen shared-storage folder, with restore on first launch. Re-import from the SMS inbox after a reinstall. |
| Month definition | Salary cycle. A cycle starts when a credit tagged Salary arrives and ends at the next salary credit. Salary usually lands on the last working day of the month (Friday if month end falls on a weekend). Detection is a large credit plus keywords or sender, confirmed by the user. |
| Tagging | Seeded default groups plus a merchant/keyword rules table. Tagging an unknown merchant saves a rule. Untagged transactions trigger an action notification with group buttons. |
| Nudges | Per goal: `monthly set-aside = (target - saved) / months left`. Cycle budget = `income - set-asides - spent`. A nudge fires when the budget goes below zero or below a threshold, and says how much the spend delays each goal. |
| Data capture | **Battery-first. No always-on listener, foreground service or SMS receiver.** Pull-on-open sync, plus one WorkManager periodic job every few hours with battery-friendly constraints (batched, not-low-battery, optional charging-only). |
| Sources | The SMS inbox is the source of truth (lossless, readable at any time). Bank notifications are best-effort, limited to those still active at sync time, and deduped against SMS. |
| Bank input | The user selects their banks (initially **SBI** and **Axis**). Each bank has a parser profile (sender IDs plus message templates). Only SMS from the selected banks' senders is read. This is simpler, more accurate, and reads less private data. |
| Paste-a-message | A "Message Playground" lets the user paste any bank message. The app shows how it was parsed, lets the user tag it and save it as a transaction, and flags unparsed messages so a template can be added. This covers bootstrapping and unknown formats. |
| EPFO/PF | **Add-on, built last** (sub-task 17). Not part of the core flow. |

**Architecture sketch**
- Kotlin Expo module (`modules/spendly-native`):
  - reads the SMS inbox since a timestamp, filtered by the selected banks' sender IDs
  - reads active notifications
  - posts the tag notification with action buttons
  - schedules and cancels the WorkManager job
  - runs a pure-Kotlin parser with per-bank profiles
- JS owns the business logic: SQLite, cache, tagging rules, cycle logic, goals, nudges, rollup, backup.
- The native worker only fetches and parses new messages, writes them to a **pending-events queue** (a small file or SharedPreferences), and posts tag notifications. JS drains the queue on app open into SQLite. This avoids two writers on one SQLite database.
- Parsing lives in one place (Kotlin). The Message Playground calls the same native parser, so pasted messages behave exactly like real ones.
- Data flow in JS: `UI hooks -> cache -> repositories -> SQLite`. Screens never call repositories directly.

**Caching design (applies to sub-tasks 3 to 8, 11, 14, 16)**
- **Scope:** in-process memory only, plain JS `Map` structures with no new dependency. It is lost when the process dies and rebuilt lazily from SQLite. It is never a second source of truth.
- **Read-through:** cache lookups by a stable key (for example `cycle:{id}:aggregates`, `txns:{cycleId}`, `groups`, `rules`, `goals`, `summaries`). On a miss, load from the repository, store, and return.
- **Write-through with invalidation:** every write goes to SQLite first and then updates or invalidates the affected keys. A write that fails must not change the cache.
- **Two data classes, two policies:**
  - *Hot, mutable data* (current cycle transactions, current cycle aggregates, goals, rules, groups, settings, bank selection): kept in cache, invalidated by dependency on any write that touches it.
  - *Immutable data* (closed `cycle_summaries`, and report aggregates for closed periods): cached with no expiry, since closed cycles never change. Invalidated only by restore or rebuild.
- **Derived data:** group totals, cycle aggregates, report buckets and goal budget are memoized from cached transactions, and recomputed only when the cycle's transactions change. Compute incrementally where cheap (add or subtract a single transaction) and fall back to a full recompute when unsure.
- **Startup hydrate:** warm only what the first screen needs (active cycle, groups, rules, current-cycle aggregates). Other tabs load lazily on first visit.
- **UI subscription:** the cache exposes subscribe/notify so React components re-render via `useSyncExternalStore` when keys they read change. Hooks wrap this (for example `useCycleAggregates()`).
- **Bounded size:** closed-period report results use a small LRU with a size cap. Current-cycle data is naturally small because raw transactions are evicted at cycle end.
- **Coherence events (must invalidate):** sync inserts, manual add, edit, tag change, rule create or retro-tag, goal change, rollup and eviction, backup restore, SMS rebuild, bank toggle.
- **Out of scope:** persistent or disk caches, cross-process sharing with the native worker. The native worker has its own small native storage (see sub-task 13). JS reconciles after draining the queue.
- **Not cached:** raw SMS or notification content, and anything from the native module besides the already-parsed results.

**Mandatory process notes for implementers**
- Per [`AGENTS.md`](AGENTS.md), verify every Expo, EAS and React Native API against the SDK 58 docs (https://docs.expo.dev/versions/v58.0.0/ and https://docs.expo.dev/llms.txt) before use.
- Install packages with `npx expo install <pkg>`.
- Run `npx expo lint` and `npx tsc --noEmit` before marking any sub-task done.
- Never log SMS bodies, account numbers or balances. Keep raw text only in the local DB. Never commit real messages. Test fixtures must be anonymised.
- Don't invent message formats. SBI and Axis templates should be derived from the user's own real (anonymised) messages. The user will provide samples via the Playground or directly.

**Known risks and caveats (decided, not open)**
- `READ_SMS` is a restricted permission. This is fine for a sideloaded personal build and is the reason Play Store publishing is out of scope.
- Reading *active notifications of other apps* needs a `NotificationListenerService` that the user enables in system settings. The service will be a **no-op** (empty callbacks, no work or I/O). It exists only so `getActiveNotifications()` can be called on app open. If the idle cost looks material in practice, notification reading can be dropped, since SMS already covers the data.
- Tag prompts and nudges are not instant. They appear at the next WorkManager run (a few hours) or at app open. This is an accepted trade-off for battery health.
- Bank SMS formats change over time. The parser must fail safe: an unparsed message is kept as "needs review" and not silently dropped or guessed.
- Holidays aren't modelled. If salary arrives on a different day, cycle start follows the actual detected credit, and the user can manually start or fix a cycle.
- Stale-cache risk: the cache must be invalidated on every write path above. Because the app is single-process on the JS side and all writes go through repositories, there is one choke point to enforce this.

---

## Sub-Tasks

> Process sub-tasks one at a time, in order. Update each **Status** when done and add any hand-off context for the next sub-task under it.

### 1. Foundation: dependencies, dev build, theme, navigation shell
- **Intent:** Replace the starter template with the app skeleton and a vibrant design system, and make the project buildable as an Android development build.
- **Expected Outcomes:**
  - The app runs as an Android dev build with four tabs (Dashboard, Reports, History, Goals) and a Settings entry point.
  - A themed design system (palette, group colors, card, amount text, chart palette) exists in the theme constants.
  - Lint and typecheck pass.
- **Todo List:**
  1. Install `expo-dev-client`, `expo-sqlite`, `expo-notifications`, `expo-file-system` and `react-native-svg`, using `npx expo install`. Choose the chart approach (`react-native-svg` plus a lightweight chart lib, or custom SVG) after checking SDK 58 compatibility.
  2. Update `app.json`: Android package name, permissions (`READ_SMS`, `POST_NOTIFICATIONS`), and the plugins needed. Do not hand-edit `android/`.
  3. Remove the template content: starter screens, `animated-icon`, `hint-row`, `web-badge`, and the `reset-project` script if no longer wanted.
  4. Extend [`src/constants/theme.ts`](src/constants/theme.ts) with vibrant brand colors, semantic colors (income, expense, savings), and a per-group color palette. Keep `Colors`, `Spacing` and `Fonts`.
  5. Rework [`src/components/app-tabs.tsx`](src/components/app-tabs.tsx) to four tabs with icons. Add a Settings route reachable from the Dashboard header.
  6. Add shared UI primitives: `Card`, `Money` (INR formatting), `SectionHeader`, `GroupChip`.
- **Relevant Context:** [`src/app/_layout.tsx`](src/app/_layout.tsx), [`src/components/app-tabs.tsx`](src/components/app-tabs.tsx), [`src/constants/theme.ts`](src/constants/theme.ts), [`app.json`](app.json), [`AGENTS.md`](AGENTS.md).
- **Status:** [x] done
- **Hand-off notes for sub-task 2 onwards:**
  - **Verified against SDK 58 docs:** `expo-dev-client` (~58.0.21), `expo-sqlite` (~58.0.18), `expo-notifications` (~58.1.9), `expo-file-system` (~58.0.14) and `react-native-svg` (15.16.0) were installed with `npx expo install`. `expo-sqlite` and `expo-notifications` are registered as config plugins in `app.json`. The other three need no plugin entry. `NativeTabs` is imported from `expo-router/native-tabs` (SDK 58 path).
  - **Not yet done on a device:** no dev build has been created or run. To build: `npx expo run:android` (generates `android/` via CNG, which is gitignored and must not be hand-edited) or Expo Build. Only `npx expo lint`, `npx tsc --noEmit` and `npx expo config --type prebuild` were run.
  - **Chart approach:** only `react-native-svg` is installed. No chart library was added. Sub-task 6 should either draw pie and bar charts with custom SVG (the data is small) or check a library's SDK 58 compatibility first.
  - **`app.json`:** Android package is `com.sairupathota.spendly`, a placeholder. Change it before the first install if you want another id, since changing it later means a new app. Permissions are `READ_SMS` and `POST_NOTIFICATIONS`. The `expo-notifications` plugin sets a brand color only. The notification small icon is still the default (add a 96x96 white png via the plugin's `icon` option later).
  - **Routing:** `src/app/_layout.tsx` is now a root `Stack` holding `(tabs)` (header hidden) and `settings`. Tabs live in `src/app/(tabs)/` (`index`, `reports`, `history`, `goals`), and [`src/components/app-tabs.tsx`](src/components/app-tabs.tsx) holds the `NativeTabs`. The Dashboard header has a gear icon linking to `/settings`. Sub-task 10 and 16 fill in Settings. All five screens are placeholders. The root layout maps the palette onto the React Navigation theme.
  - **Theme:** [`src/constants/theme.ts`](src/constants/theme.ts) keeps `Colors`, `Spacing` and `Fonts`. New exports: `Brand`, `GroupColors` (keys are the default group names Food, Travel, Bills, Shopping, Health, Entertainment, Rent, Salary and Other, which the sub-task 2 seed must reuse), `ChartPalette`, `Radius`. `Colors` gained `border`, `primary`, `income`, `expense`, `savings` and `warning`, so `ThemedText themeColor` and `ThemedView type` accept them. `ThemedText`'s `linkPrimary` still has a hard-coded blue and could use `primary`.
  - **Primitives** in `src/components/`: `Card` (optional `accentColor`), `Money` (`amount` in rupees, `tone`, `showSign`, `hideDecimals`, plus the exported `formatINR`), `SectionHeader` (optional action), `GroupChip` (plus the exported `groupColor(name)` with an `Other` fallback) and `Screen` (safe-area, scrolling, titled shell for tab screens). `Money` takes whole-rupee numbers. If sub-task 2 stores paise as integers, convert at the boundary.
  - **Removed:** the starter screens, `animated-icon`, `hint-row`, `web-badge`, `external-link`, `ui/collapsible`, the web tab bar (`app-tabs.web.tsx`), `use-color-scheme.web.ts`, the `reset-project` script and npm script, and the template images and tab icons. The app is Android-only, so the web tab bar was dropped. `app.json` still has a `web` block and the `react-native-web` dependency, which sub-task 16 can clean up. `AGENTS.md` does not exist in the repo. The rules in the plan's "Mandatory process notes" were followed instead.
  - **Lint:** `npx expo lint` was not set up in the template. Running it installed `eslint` and `eslint-config-expo` and created `eslint.config.js`. Both checks pass clean.
  - **Known issue:** `npm audit` reports 3 moderate `minimatch` advisories reached through `expo` and `@expo/fingerprint`. The only fix npm offers is a breaking downgrade to Expo 52, so it was left alone. Re-check after SDK 58 patch releases.

### 2. Data layer: SQLite schema, migrations, repositories
- **Intent:** Establish a durable, typed local data model that every feature builds on. Repositories are the only code that touches SQLite.
- **Expected Outcomes:**
  - The database opens with versioned migrations.
  - Typed repositories exist for all entities.
  - A seed routine creates default groups and optional demo data.
- **Todo List:**
  1. Define tables:
     - `transactions`: id, amount, type (credit or debit), merchant, group_id, source (sms, notification, manual or pasted), source_ref, bank_id, timestamp, cycle_id, raw_hash, balance_after (nullable), status (parsed or needs_review).
     - `groups`: name, color, icon, is_default.
     - `rules`: pattern, group_id, match type.
     - `banks`: bank key (sbi, axis), enabled, sender IDs.
     - `cycles`: start, end (nullable), salary_amount, opening_balance, status (active or closed).
     - `cycle_summaries`: per-cycle totals, per-group totals, income, expenses, savings, closing balance.
     - `goals`: name, target_amount, target_date, saved_amount.
     - `goal_contributions`.
     - `settings`: last_sync_ts, nudge_threshold, backup_uri, and similar.
     - `nudge_log`.
  2. Add indexes on timestamp, cycle_id, group_id and raw_hash. Make the dedupe key unique.
  3. Build the migration runner.
  4. Build typed repositories and query helpers (transactions by range, group totals). Make every write return enough information (affected ids, cycle id) for the cache to invalidate precisely (see sub-task 3).
  5. Seed default groups (Food, Travel, Bills, Shopping, Health, Entertainment, Rent, Salary, Other and so on) and optional dev demo data to build UI against.
- **Relevant Context:** A new `src/db/` directory. Follow the `@/` path alias used in [`tsconfig.json`](tsconfig.json).
- **Status:** [x] done
- **Hand-off notes for sub-task 3 onwards:**
  - **SQLite & Migration Runner (`src/db/`):**
    - SQLite database is initialized with `initDatabase({ withDemoData?: boolean })` in [`src/db/index.ts`](src/db/index.ts). File name is `spendly.db`.
    - `runMigrations()` in [`src/db/migrations.ts`](src/db/migrations.ts) executes versioned migrations within an exclusive transaction (`withExclusiveTransactionAsync`), records applied migrations in `schema_migrations`, sets `PRAGMA user_version`, and enables `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;`.
  - **Schema & Indexes ([`src/db/schema.ts`](src/db/schema.ts)):**
    - Tables: `transactions`, `groups`, `rules`, `banks`, `cycles`, `cycle_summaries`, `goals`, `goal_contributions`, `settings`, `nudge_log`, `schema_migrations`.
    - `transactions.raw_hash` is unique and indexed (`idx_transactions_raw_hash`), serving as the dedupe key for idempotent batch inserts (`INSERT OR IGNORE`).
    - Indexes created on `transactions(timestamp DESC)`, `transactions(cycle_id)`, `transactions(group_id)`, `transactions(status)`, `transactions(type)`, `rules(group_id)`, `rules(priority DESC)`, `cycles(status)`, `cycles(start_date DESC)`, `cycle_summaries(start_date DESC)`, `goal_contributions(goal_id)`, `goal_contributions(timestamp DESC)`, `nudge_log(timestamp DESC)`, and `nudge_log(cycle_id)`.
  - **Money Storage Unit & Conversion Boundary Decision:**
    - **Decision:** All monetary amounts (`amount`, `salary_amount`, `opening_balance`, `income`, `expenses`, `savings`, `closing_balance`, `target_amount`, `saved_amount`, `threshold_amount`, `budget_remaining`) are stored in SQLite as **integer PAISE** (`INTEGER`). 1 Rupee = 100 Paise.
    - **Rationale:** Storing paise as integers avoids floating-point rounding errors and precision loss during SQL aggregations (`SUM`), differences, and cycle rollups.
    - **Conversion Boundary:** In [`src/db/types.ts`](src/db/types.ts), `paiseToRupees(paise: number): number` (divides by 100) and `rupeesToPaise(rupees: number): number` (multiplies by 100 and rounds) are exported. Repositories and cache operate strictly on integer paise. Conversion to whole or fractional rupees occurs only when passing values to UI components such as `<Money amount={paiseToRupees(paiseAmount)} />` or `formatINR`.
  - **Repositories & Cache Invalidation Payloads ([`src/db/repositories/`](src/db/repositories/index.ts)):**
    - Repositories: `TransactionRepository`, `GroupRepository`, `RuleRepository`, `BankRepository`, `CycleRepository`, `CycleSummaryRepository`, `GoalRepository`, `SettingRepository`, `NudgeLogRepository`.
    - Every write mutation method returns `RepositoryWriteResult<T>` containing `{ data: T, invalidation: InvalidationInfo }`.
    - `InvalidationInfo` includes `entity` (`'transaction' | 'group' | 'rule' | 'bank' | 'cycle' | 'cycle_summary' | 'goal' | 'goal_contribution' | 'setting' | 'nudge_log'`), `action` (`'insert' | 'update' | 'delete' | 'bulk_insert' | 'bulk_delete' | 'rollup' | 'reset'`), `affectedIds: string[]`, and optional `cycleId`, `groupId`, `goalId`, and `timestamp`.
    - Sub-task 3's cache layer can inspect `invalidation` to pinpoint which cache keys (e.g. `txns:${cycleId}`, `cycle:${cycleId}:aggregates`, `groups`, `rules`, `goals`, `summaries`) to invalidate.
  - **Seeding ([`src/db/seed.ts`](src/db/seed.ts)):**
    - `seedDefaults(db)` runs on initial setup and idempotently creates the 9 default groups matching `GroupColors` in [`src/constants/theme.ts`](src/constants/theme.ts), default banks (SBI enabled, Axis disabled), starter merchant auto-tagging rules (Swiggy, Zomato, Uber, Amazon, Bescom, Airtel, Apollo, Netflix, NoBroker, etc.), and default settings (`nudge_threshold: 500000` paise = ₹5,000, `nudges_enabled: true`, `sync_interval_hours: 6`).
    - `seedDemoData(db)` seeds an active cycle, a closed cycle summary, 2 sample goals with contributions, and 11 realistic transactions across various groups (including one untagged transaction).
  - **Validation:** Both `npx expo lint` and `npx tsc --noEmit` pass with zero errors and warnings.

### 3. In-memory cache layer
- **Intent:** Serve reads from memory so screens, tab switches and re-renders don't repeatedly query SQLite, while keeping SQLite the single source of truth.
- **Expected Outcomes:**
  - A cache module sits between the UI and the repositories. UI code reads only through cache-backed hooks and services.
  - Repeated reads of the same data (for example the Dashboard after switching tabs) don't touch the DB.
  - Any write (add, edit, tag, rule, goal, sync insert, rollup) is reflected in the UI without a manual refresh, and never leaves stale data.
  - Closed-cycle summaries and closed-period reports are cached without expiry. Hot current-cycle data is invalidated on write.
  - Unit tests cover hit, miss, invalidation, failed-write and LRU eviction behavior.
- **Todo List:**
  1. Define the key scheme and the dependency map: which writes invalidate which keys (see "Caching design" above).
  2. Implement a small generic cache core: a `Map` store, get-or-load (read-through) with in-flight request de-duplication so concurrent identical reads share one DB call, `set`, `invalidate(key or prefix)` and `clear`.
  3. Add subscribe/notify and a hook helper built on `useSyncExternalStore`, so components re-render when the keys they read change.
  4. Add an LRU wrapper with a size cap for closed-period report results. Leave unbounded entries only for the small current-cycle sets and for immutable closed summaries.
  5. Wrap the repositories: reads go through the cache, writes go to SQLite first and then update or invalidate keys. On write failure the cache is left untouched.
  6. Add derived-data memoization (cycle aggregates, group totals), recomputed only when the underlying transactions change. Use incremental update for single add, edit or delete when simple, otherwise a full recompute.
  7. Add a startup hydrate step (active cycle, groups, rules, current aggregates) and a `clearAll` used by restore, rebuild and rollup.
  8. Tests for the above, using fake repositories to assert DB call counts.
- **Relevant Context:** A new `src/cache/` directory over `src/db/` from sub-task 2. Domain functions from sub-task 4 are used for derived data. Every later screen and the sync pipeline consume this layer, not the repositories directly.
- **Status:** [x] done
- **Hand-off notes for sub-tasks 5, 6, 7, 8 (and all later sub-tasks that need cache reads/writes):**
  - **Cache module location:** `src/cache/` — barrel at [`src/cache/index.ts`](src/cache/index.ts). Import via `@/cache/...`.
  - **Key scheme (stable string keys — never hard-code these, use the factories):**
    - `KEYS.GROUPS` → all groups list
    - `KEYS.RULES` → all rules list
    - `KEYS.BANKS` → all banks list
    - `KEYS.GOALS` → all goals list
    - `KEYS.GOAL_PLANS` → derived GoalPlan[] (computed from goals by `CachedGoalService.getGoalPlans()`)
    - `KEYS.SUMMARIES` → all cycle summaries list
    - `KEYS.CYCLE_ACTIVE` → active Cycle (or null)
    - `keyTxns(cycleId)` → `Transaction[]` for that cycle
    - `keyAggregates(cycleId)` → `CycleAggregation` memoized from cached transactions
    - `keyReport(cycleId, granularity)` → `BucketTotals[]` in LRU (closed cycles only)
  - **How to add a new cached read:** `cache.store.get<T>(key, () => repo.loadX())` inside a service method. That's it — first call loads, subsequent calls return cached. See `CachedGroupService.getAll()` for the simplest example.
  - **How to add a new cached write:** Call the repo first (throws on error); on success call `cache.store.invalidate(key)` or `cache.store.set(key, newValue)`, then `cache.subscriber.notify(key)`. Never update the cache before the DB write. See `CachedGroupService.create()`.
  - **How to add a new screen hook:** Use `useCacheSubscription([key1, key2, ...])` from `@/cache/hooks` to get a tick counter. Put all data loading inside a `useEffect(..., [tick])` that returns a cleanup `cancelled = true`. **Never call `setState(...)` synchronously at the top of an effect** — only call it inside async `.then()` callbacks. Define key arrays as module-level constants (not inline in the component) to avoid re-subscribing on every render.
  - **Service singletons:** `getCacheServices()` from `@/cache/cache-services` returns `{ transactions, groups, rules, goals, cycles, summaries, reports, cache }`. UI hooks must only call these; they must never call `getDatabase().repositories.*` directly.
  - **Startup hydrate:** `hydrate()` in `src/cache/cache-services.ts` is called by `DatabaseGate` after `initDatabase` resolves. It warms active cycle, groups, rules, goals, and current-cycle aggregates. Add any new startup-critical data there.
  - **clearAll:** `clearAll()` from `@/cache/cache-services` drops everything (hot store + LRU). Call it in backup restore and SMS rebuild, then call `hydrate()` again.
  - **Batched invalidation:** Wrap multi-key invalidations in `cache.subscriber.beginBatch()` / `cache.subscriber.endBatch()` so React re-renders only once. `CachedTransactionService` already does this for insert/update/delete.
  - **LRU for reports:** Closed-period `BucketTotals[]` live in `cache.reportLRU` (capped at `REPORT_LRU_SIZE = 24`). `CachedReportService.getBuckets(cycleId, granularity, isClosed)` handles the routing — pass `isClosed: true` for closed cycles.
  - **Existing screen hooks:**
    - `useDashboardData()` → Dashboard (cycle, aggregation, balancePaise, groups, transactions). In `src/hooks/use-dashboard-data.ts`.
    - `useActiveCycle()`, `useCycleAggregation(cycleId)`, `useGroups()` — also in `use-dashboard-data.ts`, for sub-task 5's finer-grained components.
    - `useGoals()` → GoalsState (goals + plans). In `src/hooks/use-goals-data.ts`.
    - `useHistory()` → HistoryState (summaries). In `src/hooks/use-history-data.ts`.
    - `useActiveCycleReport(granularity)`, `useReportBuckets(cycleId, granularity, isClosed)` → ReportState. In `src/hooks/use-reports-data.ts`.
  - **Dashboard screen:** `src/app/(tabs)/index.tsx` still uses `useDashboardData()` (cache-backed). The `transactions` field is included. DashboardData no longer exports `transactions` separately — the data object has `{ cycle, aggregation, balancePaise, groups, transactions }`. Sub-task 5 replaces `index.tsx` with the full Dashboard (virtualized list, filters, edit sheet).
  - **Money is paise:** All amounts in cache are integer paise. Convert to rupees with `paiseToRupees()` from `@/db/types` only at the UI boundary.
  - **Tests:** `src/cache/__tests__/` has 34 tests covering store hit/miss/dedup/error, LRU eviction, subscriber batching, `CachedTransactionService` DB-call counts + delta correctness + failed-write safety, and `CachedGoalService` invalidation. Run `npm test`.
  - **Validation:** `npx expo lint`, `npx tsc --noEmit`, and `npm test` all pass clean (110 tests total).

### 4. Domain logic: cycles, aggregation, goal math (pure TypeScript)
- **Intent:** Keep business rules pure and testable, separate from UI, cache and native code.
- **Expected Outcomes:**
  - Pure functions exist for cycle detection and bucketing, last-working-day calculation, aggregation by group and period, and goal math.
  - Unit tests cover the edge cases.
- **Todo List:**
  1. Last working day of a month, with the weekend rule (Saturday or Sunday gives Friday).
  2. Salary credit detection scoring: amount threshold relative to history, keywords, sender, and proximity to the expected date window. Produces a "probable salary" flag that needs user confirmation.
  3. Assign transactions to cycles, and open a new cycle when salary is confirmed.
  4. Aggregations: totals, savings, by group, and by day, week, month and year buckets for reports. Include a single-transaction delta form so the cache can update incrementally.
  5. Goal math: months left, monthly set-aside, and cycle budget `income - set-asides - spent`.
  6. Delay-impact calculation: how much a given spend pushes each goal back.
  7. Set up a test runner (confirm what's compatible with SDK 58) and add tests for the above.
- **Relevant Context:** A new `src/domain/` directory. It depends on the types from sub-task 2.
- **Status:** [x] done
- **Hand-off notes for sub-task 3 (cache) onwards:**
  - **Test runner:** `jest` (~30.5.2) with `jest-expo` (~58.0.15) and `@types/jest`, installed with `npx expo install ... --dev`. `npm test` runs `jest`. Config is the `jest` block in `package.json` (`preset: jest-expo`, `testMatch: src/**/*.test.ts`), so `.test.tsx` files are not picked up yet. Widen `testMatch` when you need component tests. `tsconfig.json` now has `"types": ["jest"]`, per the Expo unit-testing docs. Tests live in `src/domain/__tests__/` (76 tests). `npx expo lint`, `npx tsc --noEmit` and `npm test` all pass clean.
  - **Pure modules:** `src/domain/` has no SQLite, React or native imports and only uses `import type` from `@/db/types`. Import from `@/domain` (the `index.ts` barrel) or the individual files. The `@/` alias isn't resolved at runtime by Jest here, which is fine because the domain code only has type imports. If a future domain file needs a runtime `@/` import, add a `moduleNameMapper`. All amounts are integer paise. Dates are unix millis and calendar logic uses the device's local time zone.
  - **Aggregation, for the cache ([`src/domain/aggregate.ts`](src/domain/aggregate.ts)):**
    - `CycleAggregation` extends the `CycleAggregates` type from sub-task 2 with `groupTotals: Record<groupId, paise>`. Debits only. Untagged debits use the key `UNTAGGED_GROUP_KEY` (`''`).
    - `computeCycleAggregation(cycleId, txns)` is the full recompute. Use it as the fallback when unsure and for cache hydrate.
    - `applyTransactionDelta(agg, txn, +1 | -1)` adds or removes one transaction. `applyTransactionChange(agg, before | null, after | null)` covers insert, delete and edit. It returns a new object and never mutates its input. It returns the same object when the transaction's `cycleId` doesn't match the aggregation, so an edit that moves a transaction between cycles must be applied to **both** cycles' cached aggregations (call it once per cycle with the same before/after).
    - Deltas match a full recompute exactly (tested). Group entries that reach 0 are removed. Savings is `max(0, income - expense)`, the same as the SQL in `TransactionRepository.getCycleAggregates`.
    - Cache keys that can use these: `cycle:{id}:aggregates` (`CycleAggregation`, memoized), and report buckets from `aggregateByBucket(txns, 'day' | 'week' | 'month' | 'year')`. Weeks start on Monday and keys are sortable strings. Buckets have no incremental form, so recompute them on invalidation. `totalsByGroup(txns)` gives sorted debit totals by group.
    - **Caveat for cache invalidation:** the delta only needs the `Transaction` fields `amount`, `type`, `groupId`, `status`, `cycleId` and `timestamp`. For an edit the cache must have the **before** row, so read it from cached `txns:{cycleId}` before applying the write.
  - **Cycles ([`src/domain/cycles.ts`](src/domain/cycles.ts)):** a cycle covers `[startDate, endDate)`. The start is inclusive, so the salary credit belongs to the new cycle. The end is exclusive. An active cycle is open-ended. `findCycleForTimestamp` returns null before the first cycle or in a gap. `assignTransactionsToCycles` returns only the changes (`{ transactionId, cycleId | null }`) for a batched write. `planCycleOnSalary({ salary, activeCycle, openingBalance?, now? })` returns `{ kind: 'opened', closedCycle, newCycle }` or `{ kind: 'rejected' }`. It is pure and persists nothing. A salary at or before the active cycle's start is rejected, which is the double-close guard that sub-task 14 and 11 need. The opening balance comes from the argument, else from `balanceAfter - amount`, else 0. Sub-task 14 should pass the previous closing balance explicitly. This module does not write the summary or evict rows.
  - **Salary detection ([`src/domain/salary.ts`](src/domain/salary.ts)):** `scoreSalaryCredit(txn, ctx)` returns `{ score 0-100, probable, requiresConfirmation: true, reasons[] }`. Weights: amount 30, keyword 30, known sender 20, date 20. The default threshold is 50 and the default minimum is ₹10,000. The amount compares against `previousSalaryAmounts` (confirmed salaries, median, within 20% for full credit and 40% for half), else `creditHistory` (at least 2x the median), else the minimum. Keywords match on word boundaries ("SAL" matches, "SALAD" doesn't). Date uses distance to the last working day of the previous, same or next month (within 1 day = full, within `windowDays` = half). The "sender" signal is an employer name substring match on `merchant`, supplied via `knownSenders`. The `Transaction` type has no sender field. The result is only a suggestion, and sub-task 11 must show a confirmation prompt before calling `planCycleOnSalary`.
  - **Last working day ([`src/domain/working-day.ts`](src/domain/working-day.ts)):** `lastWorkingDayOfMonth(year, monthIndex0)` returns a local-midnight `Date` (Saturday and Sunday go back to Friday). Holidays aren't modelled, as the plan says.
  - **Goals ([`src/domain/goals.ts`](src/domain/goals.ts)):**
    - `monthsLeft(now, targetDate)` rounds a partial month **up** (a goal due in 3 months and 1 day has 4). It returns 0 for a past date.
    - `planGoal(goal, now)` returns `{ remainingPaise, monthsLeft, monthlySetAsidePaise, status }`. The set-aside is `ceil((target - saved) / monthsLeft)`, so it is never under-funded. Status is `completed` (saved >= target or `isCompleted`), `overdue` (date passed with money missing; the set-aside is the whole remainder) or `on_track`. It does not compare actual progress to a schedule, so there is no "behind" status yet. Sub-task 8 can add one if wanted.
    - `totalMonthlySetAside(plans)` and `cycleBudget({ incomePaise, setAsidePaise, spentPaise }) = income - setAsides - spent` (negative means overspent). Feed it `CycleAggregation.incomePaise` and `expensePaise`. Cache the goal plans against `goals` and the budget against the cycle aggregates, so a goal change or a transaction change recomputes the budget.
    - `calculateDelayImpact(budgetBefore, spend, plans)`: the free budget absorbs the spend first. The remainder comes out of set-asides, capped at their total and not double-counted if the budget is already negative. It is split across goals in proportion to their monthly set-asides, with largest-remainder rounding so shares sum exactly. Each goal's `delayMonths` is its shortfall divided by its monthly set-aside (cycles, 2 decimals) and `delayDays` assumes 30-day months. Pass the budget **before** the spend. A single spend, or the whole cycle's spend with a budget computed with 0 spent, both work for nudges (sub-task 15).
  - **Not done here (belongs to later sub-tasks):** persisting cycles or summaries (sub-tasks 11 and 14), wiring these into the cache (sub-task 3), and any UI.
  - **Stopgap added afterwards, so demo data is visible (replace in sub-tasks 3 and 5):**
    - [`src/components/database-gate.tsx`](src/components/database-gate.tsx) wraps the root `Stack` in [`src/app/_layout.tsx`](src/app/_layout.tsx). It calls `initDatabase({ withDemoData: SEED_DEMO_DATA })` once at startup and shows a spinner or an error message until the DB is ready. **`SEED_DEMO_DATA` is `true`.** Set it to `false` before real sync (sub-task 11) goes in, or demo rows will mix with real transactions. An existing install keeps its demo rows until app data is cleared.
    - [`src/hooks/use-dashboard-data.ts`](src/hooks/use-dashboard-data.ts) reads the repositories directly (active cycle, its transactions, groups) and uses `computeCycleAggregation` from `src/domain`. This **bypasses the cache on purpose** and must be replaced by cache-backed hooks in sub-task 3. Balance = `openingBalance + income - expenses`.
    - [`src/app/(tabs)/index.tsx`](src/app/(tabs)/index.tsx) shows balance, income, expenses, savings, spent by group and a plain transaction list. Sub-task 5 should replace it with the proper Dashboard (virtualized list, filters, edit sheet).
    - **Seed bug fixed:** `seedDemoData` inserted a `cycle_summaries` row whose `cycle_id` (`demo-cycle-prev`) had no row in `cycles`. With `PRAGMA foreign_keys = ON` that insert violates the foreign key and would abort the seed. It now creates the closed `demo-cycle-prev` cycle first. This was found by reading the schema and has not been run on a device.
    - The other three tabs (Reports, History, Goals) are still placeholders.

### 5. Dashboard screen
- **Intent:** The first screen: a financial snapshot you can act on.
- **Expected Outcomes:**
  - The top shows total balance, expenses, savings and cycle progress.
  - Group-based expense cards sit below the totals.
  - A transaction list shows credits and debits with tags.
  - Tap to edit a transaction's tag, merchant, amount or notes.
  - An untagged badge opens a quick-tag flow.
  - Data is read through the cache hooks, so returning to this tab is instant and edits update the UI immediately.
- **Todo List:**
  1. Header summary cards fed by cached cycle aggregates.
  2. Group breakdown (horizontal chips or cards with colors and amounts).
  3. Transaction list (virtualized) with filters (all, credit, debit, untagged, needs review).
  4. Edit sheet: change group, with an option to "apply to all from this merchant" that creates a rule.
  5. Manual add transaction.
  6. Empty and loading states. Runs against seeded demo data until native sync exists.
- **Relevant Context:** Replaces [`src/app/index.tsx`](src/app/index.tsx). Uses the primitives from sub-task 1 and the cache hooks from sub-task 3.
- **Status:** [x] done
- **Hand-off notes for sub-task 6 onwards:**
  - **Screen:** [`src/app/(tabs)/index.tsx`](src/app/(tabs)/index.tsx) is a single `FlatList` (not the `Screen` ScrollView shell) whose header holds the summary cards, the untagged badge, the group cards, and the filter bar. It reads only through `useDashboardData()`. The gear icon still links to `/settings`. Components live in `src/components/dashboard/`: `summary-cards`, `group-cards`, `transaction-list-parts` (filter bar and memoised row), `sheet` (Modal-based bottom sheet), `sheets` (Edit, QuickTag, Add), `tag-picker`, `form-field`.
  - **Pure helpers** in [`src/domain/dashboard.ts`](src/domain/dashboard.ts) (exported from `@/domain`): filters (`filterTransactions`, `countByFilter`), `cycleProgress`, input parsing and validation (`parseRupeesToPaise`, `validateTransactionDraft`, `validateTagName`), and `findRetroTagTargets`. Tests are in `src/domain/__tests__/dashboard.test.ts`.
  - **Writes** live in [`src/cache/dashboard-actions.ts`](src/cache/dashboard-actions.ts) and take the cache services as an argument (tests use fakes in `src/cache/__tests__/dashboard-actions.test.ts`). The UI reaches them through `useDashboardActions()` in `src/hooks/use-dashboard-actions.ts`. All writes go through `CachedTransactionService`, `CachedRuleService` and `CachedGroupService`, so the UI updates with no refresh. Amount (> 0, at most 2 decimals) and merchant (non-empty, at most 80 chars) are validated before any write, and a failed write returns a generic error with no cache change.
  - **Editable tags (added on user request):** `TagPicker` lets the user create, rename and recolor tags inline (the "+ New tag" and "Edit tags" links), in the edit, quick-tag and add sheets. Names are unique case-insensitively, max 24 chars. Transactions reference the group id, so a rename or recolor shows everywhere immediately. **Not done:** deleting a tag. `groups.delete` exists, but the `transactions.group_id` foreign key behaviour on delete has not been checked, so it was left out on purpose.
  - **Apply to merchant:** creates one `exact` rule (pattern is the lowercased, whitespace-normalised merchant, priority 20), or re-points an existing exact rule for that merchant, then retro-tags untagged same-merchant transactions in the **active cycle** only (the raw rows of other cycles are evicted anyway). Sub-task 11's rule matcher must lowercase and normalise the merchant the same way (`merchantKey`) when evaluating `exact` rules.
  - **Edit behaviour:** saving a transaction sets `status` to `parsed`, so it also clears "needs review". Editing the amount of a `balanceAfter` row does not adjust `balanceAfter`.
  - **Cycle progress** assumes the cycle ends on the last working day of its start month (next month's if it started on or after that day), which is only an estimate until the next salary is detected. Sub-task 14 can swap in the real end.
  - **Manual add** uses `source: 'manual'` and a `manual-<id>` raw hash, with the timestamp set to now. There is no date picker.
  - **Not verified on a device:** no dev build was run, so the Modal sheets, keyboard handling (`KeyboardAvoidingView behavior="padding"`, per the SDK 58 keyboard guide) and `removeClippedSubviews` list behaviour are unverified visually. `npx tsc --noEmit`, `npx expo lint` and `npm test` (146 tests) pass clean.
  - **Reports:** Sub-task 6 is not started. The user said the reports are "not up to the mark", and that screen is still a placeholder. Treat that as input when sub-task 6 begins.

### 6. Reports screen
- **Intent:** Visual analysis with drill-down.
- **Expected Outcomes:**
  - Bar and pie views are available and togglable.
  - Daily, weekly, monthly and yearly period switching works.
  - Tapping a slice or bar lists the underlying transactions.
  - Switching between periods already viewed is served from cache.
- **Todo List:**
  1. Period selector and range navigation.
  2. Pie chart by group, and bar chart by time bucket.
  3. Drill-down list or sheet showing the transactions behind the selected slice or bar.
  4. Handle the cycle-versus-calendar view clearly, since calendar ranges can span cycles. Yearly and old-month views read from `cycle_summaries` after eviction (see sub-task 14).
  5. Cache report results by period key. Closed periods are immutable and stay cached (LRU-capped). The open period is invalidated on writes.
- **Relevant Context:** Replaces [`src/app/explore.tsx`](src/app/explore.tsx) or a new route. Uses the aggregation functions from sub-task 4 and the cache from sub-task 3.
- **Status:** [ ] pending

### 7. History screen
- **Intent:** A permanent record of every closed cycle after raw transactions are evicted.
- **Expected Outcomes:**
  - One card per closed cycle shows income, expenses, savings, closing balance and group breakdown.
  - Data comes from `cycle_summaries`, not raw transactions, and is cached without expiry.
- **Todo List:**
  1. List of cycle summary cards, newest first.
  2. Detail view with a group breakdown chart.
  3. Month-over-month comparison.
- **Relevant Context:** `cycle_summaries` from sub-task 2, read through the cache (sub-task 3). It is populated by the rollup in sub-task 14, so use seeded summaries until then.
- **Status:** [ ] pending

### 8. Goals screen
- **Intent:** Plan future goals (for example a Wayanad trip) and see how everyday spending affects them.
- **Expected Outcomes:**
  - Goals can be created, edited and deleted with a name, target amount, future target date and saved amount.
  - Each goal shows the computed monthly set-aside, progress, and a status (on track or behind).
  - Manual contributions are supported.
- **Todo List:**
  1. Goal list and progress UI.
  2. Create and edit form with date validation (the date must be in the future).
  3. Show the computed monthly set-aside and the combined set-aside across all goals.
  4. Manual contribution entry.
  5. Show the effect of the combined set-asides on the current cycle budget.
  6. Goal changes invalidate the cached goal list and the cached cycle budget.
- **Relevant Context:** Goal math from sub-task 4, `goals` and `goal_contributions` from sub-task 2, cache from sub-task 3.
- **Status:** [ ] pending

### 9. Kotlin native module: bank profiles, SMS reading, parser
- **Intent:** Pull bank SMS from the inbox on demand with no background listener, using per-bank profiles so parsing is simple and accurate.
- **Expected Outcomes:**
  - A local Expo module exposes: permission request, `readSmsSince(timestamp, bankKeys)` and `parseMessage(text, sender?)`.
  - Bank profiles for **SBI** and **Axis** define sender ID patterns and message templates.
  - Only SMS from the selected banks' senders is read.
  - The parser returns `{amount, type, merchant, account tail, balance, reference, timestamp, raw hash, bankKey}`, or an explicit "unparsed" result for messages from a selected sender that don't match any template.
  - OTP, promotional and non-transactional messages are ignored.
  - Adding another bank means adding one profile, with no changes to the pipeline.
- **Todo List:**
  1. Scaffold a local Expo module via the Expo Modules API (verify the SDK 58 workflow in the docs), with config plugin and autolinking.
  2. Implement the permission request and the inbox reader using `ContentResolver`, filtered by sender address.
  3. Define the bank profile structure (key, display name, sender patterns, app packages, ordered list of templates) and implement the SBI and Axis profiles from the user's real, anonymised samples. Cover debit, credit, UPI, card, ATM and NEFT/IMPS shapes as the samples show.
  4. Merchant extraction per template (UPI VPA or name, POS merchant), with a safe fallback to the raw counterparty text.
  5. Expose `parseMessage` so the same code path serves the Playground (sub-task 10).
  6. Add JVM unit tests with anonymised samples per template.
  7. Expose the typed TS wrapper to JS.
- **Relevant Context:** A new `modules/spendly-native/` directory. Real message samples come from the user. Anonymise and never commit real ones.
- **Status:** [ ] pending

### 10. Bank selection and Message Playground
- **Intent:** Let the user choose which banks to track, and teach and verify the parser by pasting real messages.
- **Expected Outcomes:**
  - Onboarding and Settings let the user enable SBI and/or Axis. The choice is persisted in `banks` (and cached), and the SMS reader uses it.
  - A Playground screen: paste a message and see the parse result (type, amount, merchant, bank, balance) or "could not parse".
  - From the result, the user can pick a group and save it as a transaction (source: pasted). Duplicate pastes are rejected via the dedupe key.
  - Unparsed pastes can be saved as "needs review" so none are lost, and are visible as a list of unparsed messages to turn into templates later.
- **Todo List:**
  1. Bank selection UI, persisted through the repository.
  2. Playground screen calling the native `parseMessage`.
  3. Save-as-transaction flow with group tagging and an optional "remember this merchant" rule.
  4. "Needs review" handling, plus a way to copy an unparsed message out for creating a new template.
  5. Support pasting multiple messages at once for the initial history bootstrap.
- **Relevant Context:** `banks` table from sub-task 2, native `parseMessage` from sub-task 9, tagging logic shared with sub-task 11.
- **Status:** [ ] pending

### 11. Sync pipeline and tagging flow (JS)
- **Intent:** The on-open sync that turns raw messages into tagged transactions.
- **Expected Outcomes:**
  - On launch and on resume, the app drains the pending-events queue and reads SMS since `last_sync_ts`, for the enabled banks.
  - Results are deduped, auto-tagged by rules, assigned to a cycle, and stored.
  - Untagged transactions are surfaced for tagging.
  - Detected salary credits ask for confirmation, then open a new cycle.
  - The cache is updated once per sync batch (not once per row) so the UI re-renders only once.
- **Todo List:**
  1. Build the sync orchestrator with an idempotent insert (unique dedupe key).
  2. Rule matching (exact merchant, then keyword), with precedence. Rules are read from cache.
  3. A tagging UI (a quick-tag bottom sheet from the Dashboard badge). Saving can create a rule and retroactively tag matching untagged transactions.
  4. A salary confirmation prompt that triggers a cycle change (rollup runs in sub-task 14).
  5. Throttle sync, show sync status, and handle a revoked permission.
  6. Batch the cache invalidation and notify subscribers after the whole batch commits.
- **Relevant Context:** The module from sub-task 9, the repositories from sub-task 2, the cache from sub-task 3 and the domain functions from sub-task 4.
- **Status:** [ ] pending

### 12. Notification reading and cross-source dedupe
- **Intent:** Fill gaps using bank app notifications, without double counting.
- **Expected Outcomes:**
  - On app open, the active bank notifications are read through a no-op `NotificationListenerService`.
  - SMS and notification versions of the same transaction collapse into one record.
- **Todo List:**
  1. Add the no-op `NotificationListenerService` and its config plugin manifest entries.
  2. Add an onboarding step that deep-links to the notification access settings.
  3. Implement `getActiveBankNotifications()`, filtered to the enabled banks' app packages (set in the bank profile).
  4. Reuse the parser from sub-task 9.
  5. Dedupe on reference number, otherwise on amount, type and time window. Prefer the SMS record.
- **Relevant Context:** The module from sub-task 9. The caveat above on listener overhead applies.
- **Status:** [ ] pending

### 13. Battery-friendly background sync and tag notifications (WorkManager)
- **Intent:** Deliver tag prompts without a persistent listener.
- **Expected Outcomes:**
  - One periodic WorkManager job runs every few hours with battery-safe constraints.
  - It reads new SMS from the enabled banks, parses them, appends to the pending-events queue, and posts a notification for untagged transactions.
  - The notification has group buttons and an "Open app" action. Tapping a group saves the tag natively without opening the app.
  - A Settings toggle turns the job on or off.
- **Todo List:**
  1. Add a WorkManager dependency to the module's Gradle config.
  2. Schedule a `PeriodicWorkRequest` (interval of a few hours, for example 6) with a "battery not low" constraint. Make the charging-only option configurable, defaulting to off.
  3. The worker should be quick and idempotent: read SMS since the stored timestamp, parse, append to the queue, update the native last-read timestamp.
  4. Rule lookup in the worker: mirror merchant rules and enabled banks into native storage (SharedPreferences or a small file) whenever they change in JS, so the worker can auto-tag without opening the DB. The JS cache's rule invalidation also triggers this mirror.
  5. Notification channel, group action buttons (top groups and "Other"), and a `BroadcastReceiver` for taps that appends the tag decision to the queue and dismisses the notification. Batch multiple untagged transactions into one summarised notification.
  6. Schedule or cancel from JS, and ensure the job survives reboot (WorkManager handles it).
- **Relevant Context:** The native module from sub-tasks 9 and 12. The queue contract is shared with sub-task 11, so define its format in one place.
- **Status:** [ ] pending

### 14. Month-end rollup and eviction
- **Intent:** Close a cycle when the next salary arrives: aggregate, archive, and delete raw data while keeping the balance accurate.
- **Expected Outcomes:**
  - On salary confirmation, the previous cycle's summary is written to `cycle_summaries` (totals, per-group totals, closing balance).
  - Raw transactions of the closed cycle are deleted in one DB transaction, only after the summary is verified.
  - The opening balance of the new cycle equals the previous closing balance.
  - The cache drops the evicted cycle's raw transactions and adds the new immutable summary, and the active-cycle keys point to the new cycle.
- **Todo List:**
  1. Rollup function: compute the summary, write it, verify it, then evict raw rows, all atomically.
  2. Carry the closing balance forward into the new cycle.
  3. Make sure the salary credit belongs to the new cycle.
  4. Run a backup right after a rollup (see sub-task 16).
  5. A guard so a repeated or late sync can't double-close a cycle.
  6. Invalidate and refresh the affected cache keys after the DB transaction commits.
  7. Tests for the boundary cases (a transaction at the exact boundary, no transactions, back-to-back salary).
- **Relevant Context:** Domain functions from sub-task 4, the repositories from sub-task 2, the cache from sub-task 3, and `cycle_summaries` consumed by sub-tasks 6 and 7.
- **Status:** [ ] pending

### 15. Goal nudges
- **Intent:** Protect savings goals by warning when spending eats into them.
- **Expected Outcomes:**
  - After each sync, the remaining cycle budget is recomputed (from the cached aggregates).
  - If it drops below zero, or below the user threshold, a local notification and an in-app banner appear.
  - The message states how much the spend delays each goal.
  - Nudges are rate-limited and logged.
- **Todo List:**
  1. Evaluate nudge conditions after sync and on manual edits.
  2. Compose a message from the delay-impact calculation, naming the goals affected.
  3. Rate limiting (at most one nudge per threshold crossing per cycle, and an hourly cap) using `nudge_log`.
  4. Settings: threshold amount and enable or disable.
  5. In-app banner on the Dashboard and Goals screens.
- **Relevant Context:** Domain functions from sub-task 4, `expo-notifications` (verify the SDK 58 API), the sync pipeline from sub-task 11.
- **Status:** [ ] pending

### 16. Backup, restore, reinstall recovery, settings and hardening
- **Intent:** Data must survive an app data wipe or reinstall, and the app must be trustworthy day to day.
- **Expected Outcomes:**
  - A JSON backup (summaries, goals, rules, groups, banks, settings, and current-cycle data) is written to a user-chosen folder in shared storage via the Storage Access Framework.
  - On first launch with an empty DB, the app offers to restore from that backup.
  - A "rebuild from SMS history" action re-imports the transactions still in the SMS inbox for the enabled banks.
  - After any restore or rebuild, the cache is fully cleared and re-hydrated.
  - First-run onboarding walks through bank selection, SMS permission, notification permission, notification access and the backup folder. Settings covers the sync toggle, thresholds, groups, rules and manual cycle start.
  - Privacy and battery hygiene are verified.
- **Todo List:**
  1. Backup folder selection via SAF, with the URI persisted across restarts (verify the `expo-file-system` SDK 58 API).
  2. Versioned export and import with schema validation (fail safe on bad input). Export reads from SQLite, not from the cache.
  3. Auto-backup after sync, rollup and goal or rule changes, debounced.
  4. A restore flow on empty DB, and a manual restore in Settings.
  5. Rebuild from SMS: re-run the sync pipeline from timestamp 0 and skip transactions that belong to already-closed cycles, so no duplicates are created against restored summaries.
  6. Exclude the DB from Android cloud auto-backup, so there is a single backup path.
  7. Call `clearAll` and the startup hydrate from the cache layer after restore or rebuild.
  8. Onboarding with graceful degradation when a permission is denied, and the Settings screen.
  9. Audit logging so no SMS content, amounts or account numbers appear in logs.
  10. Check battery behavior using Android's battery stats and confirm no persistent services are running. Check memory use with a representative transaction volume to confirm the cache stays small.
  11. Manual end-to-end test on the device. Final `npx expo lint`, `npx tsc --noEmit`, `npx expo-doctor`.
- **Relevant Context:** The repositories from sub-task 2, the cache from sub-task 3, the sync pipeline from sub-task 11, and all of the above.
- **Status:** [ ] pending

### 17. Add-on: EPFO / PF messages
- **Intent:** Recognise EPFO provident fund messages (contribution credits and similar) without letting them distort the spendable balance, salary detection or reports. This is an optional add-on, built after the core is working.
- **Expected Outcomes:**
  - EPFO/PF messages are recognised and kept apart from normal bank credits and debits.
  - PF contributions are tracked as a separate non-spendable "PF balance" and don't count toward the cycle budget, expenses or salary detection.
  - The user can see the PF balance and contribution history in one place (for example a card on the Dashboard or Goals screen).
  - Anything unrecognised still lands in "needs review" via the existing fail-safe.
- **Todo List:**
  1. Collect the user's real (anonymised) EPFO/PF messages and confirm which senders and fields exist. **Do not assume a format.** Formats must come from the user's samples.
  2. Add an EPFO profile to the bank profile mechanism from sub-task 9, flagged as a non-spendable asset type.
  3. Extend the data model with an asset or "non-spendable" flag on transactions, or a separate `pf_entries` table, plus a migration.
  4. Exclude non-spendable entries from cycle aggregates, the salary detector, nudges and goal budget math, and give them their own cache keys.
  5. Add a PF balance card and history view.
  6. Include PF data in backup and restore, and the SMS rebuild.
  7. Use the Playground (sub-task 10) to test EPFO samples.
- **Relevant Context:** Bank profile structure from sub-task 9, domain aggregations from sub-task 4, cache from sub-task 3, backup in sub-task 16.
- **Status:** [ ] pending
