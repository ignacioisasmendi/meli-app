# CLAUDE.md — meli-inventory

Fullstack **Next.js 16** (App Router) + React 19 + TS 5 app: multi-account Mercado
Libre inventory & operations. Server Actions + Route Handlers → Prisma/Postgres
directly (no separate backend). See `README.md` for full setup.

## Commands

```bash
npm run dev            # Dev server on :3002
npm run typecheck      # tsc --noEmit — FAST type-check, use this (not `next build`)
npm run lint           # eslint
npm run prisma:migrate # create/apply migrations
npm run prisma:seed    # demo data
```

## Setup / env (check first when something won't build)

`.env.local` is git-ignored. Required names are in `.env.example`:
`APP_BASE_URL AUTH0_* DATABASE_URL DIRECT_URL TELEGRAM_BOT_TOKEN TELEGRAM_CHAT_ID
ML_CLIENT_ID ML_CLIENT_SECRET ML_REDIRECT_URI CRON_SECRET USD_ARS_RATE
ANTHROPIC_API_KEY EXTENSION_TOKEN`. A
missing-config error almost always means a missing env var, not a code bug.

## Architecture

- **`app/(dashboard)/*`** — feature pages (Server Components for reads).
- **`actions/*`** — Server Actions for writes. Always `requireUser()` + Zod-validate.
  Return `ActionResult` (`{ ok: true } | { ok: false; error }`); client shows a toast.
- **`app/api/*`** — Route Handlers: `mercadolibre/{connect,callback}`,
  `webhooks/mercadolibre`, `cron/{refresh-tokens,daily-summary}`, `reports/[type]` (CSV),
  `imports/parse-screenshot` (Claude vision → draft purchase lines; see `docs/amazon-import.md`),
  `imports/extension` (the browser extension in `extension/` reads the order off the Amazon
  page's DOM — `parse-order.js`, no AI — and posts it → `ImportDraft`, reviewed at
  `/purchases/import?draft=…`).
  Webhooks/cron/callback/extension are excluded from the auth redirect in `middleware.ts`;
  the extension route checks `EXTENSION_TOKEN` itself.
- **`lib/inventory/`** — `stock.ts` (the single source of truth for stock math:
  `applyPurchase`/`applySale`/`applyAdjustment`, FIFO batch consumption, transactional
  movements) and `profit.ts`. **Don't mutate Product stock counters outside these.**
  Cost arrives in two stages: `landed.ts` allocates the supplier's own tax/shipping at
  purchase time, then `shipment.ts` (pure allocation) + `shipment-costing.ts` (the DB
  half) spread the USA→Argentina courier bill across a `Shipment`'s batches on arrival.
  A batch stores `goodsUnitCostUsd + freightUnitCostUsd = unitCostUsd`; only
  `unitCostUsd` feeds FIFO and profit.
  `returns.ts` unwinds a sale (cancel / open return / receive / refund-no-return); it owns
  the status + money side and calls `reverseSale` in `stock.ts` for the stock side.
- **`lib/mercadolibre/`** — `oauth.ts`, `client.ts` (per-account `mlGet` with auto token
  refresh), `sync.ts` (`processOrder` = idempotent order→sale pipeline, incl. cancellation;
  `processClaim` = returns/refunds; `syncAccountListings`), `simulator.ts` (the
  `/simulator` page: stores a fake order + MP payment as `MlSimulatedOrder` in the
  APIs' own response shape and POSTs ML's exact `orders_v2` notification to our
  webhook; `processOrder` reads that fixture instead of calling ML, and books the
  sale with `source: SIMULATED`).
- **`lib/telegram/`** — `client.ts` (`sendTelegramMessage`, never throws) + `messages.ts`.
- **`lib/imports/`** — `amazon-order.ts` (types + total reconciliation, dependency-free),
  `amazon-screenshot.ts` (Claude vision extraction, server only),
  `match-product.ts`. An `ImportDraft` never touches stock: importing it goes through
  `importPurchases`, which marks it `IMPORTED` in the same transaction and saves each
  line's ASIN as a `ProductAlias` (supplier + ASIN → product); drafts map known ASINs
  first, then fall back to `matchProduct` by name.
- **`lib/purchases.ts`** — read side of purchases, grouped by `PurchaseOrder` (the
  supplier order) rather than by line.
- **`lib/metrics.ts`** (dashboard) and **`lib/reports.ts`** (reports + CSV) — read aggregates.

## Conventions

- Stock changes go through `lib/inventory/stock.ts` inside `prisma.$transaction`, then
  call `checkLowStock(productId)` (Telegram) and `revalidatePath`.
- A batch is only sellable once it reaches `WAREHOUSE`/`AVAILABLE`, which is exactly when
  `costShipment` puts it there — so freight is known before FIFO can consume it and
  provisional costs never reach a sale.
- Sales are idempotent on `Sale.mlOrderId`; webhooks dedupe on `WebhookEvent.dedupeKey`
  (`topic|resource|sent`) — NOT on `(topic, resource)`, since ML re-notifies the same
  resource on every state change and an order's cancellation would be swallowed.
- A reversed sale keeps its gross figures; `refundedArs` / `reversedProfitUsd` sit beside
  them so every aggregate can net out with `SUM(gross) - SUM(reversed)` in one query. Use
  `netRevenueArs` / `netProfitUsd` from `lib/inventory/returns.ts` for per-row reads.
- Editing/deleting a purchase goes through `revisePurchase` / `removePurchase` in `stock.ts`:
  both refuse once a unit was sold or sent to Full (`purchaseEditBlocker`). A
  `PurchaseOrder`'s `taxUsd`/`shippingUsd` header always equals the sum of its lines —
  `syncOrderTotals` in `actions/purchases.ts` re-sums it (and drops an empty order) after
  any line joins, leaves or is repriced.
- Returned goods only re-enter stock at `receiveReturn` (physical receipt), never when the
  claim opens — otherwise units still in the mail would look sellable.
- Money: ML revenue is ARS; cost/profit are USD via `getUsdArsRate()` — the Saldo
  `banco/banco_ar_usd` **bid** (what we pay to buy USD), cached once per Argentina day,
  falling back to the `usdArsRate` Setting then `USD_ARS_RATE`. Use `formatArs` /
  `formatUsd` from `lib/utils.ts`.
- Peso costs that feed a stored USD figure (e.g. a shipment's local delivery) must store
  the rate used alongside the amount, so re-costing later can't move booked landed costs.
- An import groups its lines under a `PurchaseOrder`. What the supplier billed for a line
  is `unitPriceUsd * quantity + taxUsd + shippingUsd`, all stored on the `Purchase` and
  all immutable. Never infer the tax from `unitCostUsd`/`totalCostUsd`: `costShipment`
  overwrites those two with the freight-inclusive landed figure, which is what FIFO and
  profit read. Import freight belongs to the batch, not to the order.
- shadcn/ui in `components/ui` (Tailwind v4, "new-york"). Match existing component patterns.

## Loading states

- Every route has a `loading.tsx` built from `components/dashboard/skeletons.tsx`, shaped
  like the page. Pages are `force-dynamic`, so without it Next prefetches nothing and a
  click freezes until the whole page renders. `(dashboard)/error.tsx` and `not-found.tsx`
  keep failures inside the app shell.
- Pages with independent widgets stream them: one async component per widget, each in its
  own `<Suspense>` with a same-size skeleton (see `dashboard-sections.tsx`, reports tabs).
- Buttons that run an action take `loading={isPending}` (spinner + disabled). When several
  buttons share one transition, track which was pressed so only it spins.
- Run actions through `useServerAction` (`lib/hooks/use-server-action.ts`), or wrap the
  transition in try/catch: a throw inside a transition reaches `error.tsx` and replaces the
  page instead of showing a toast.
- A server-owned value edited in place (status/link selects) uses `useOptimisticValue`: it
  shows the pick at once and falls back on its own if the save fails. Pass
  `loading={isPending}` to `SelectTrigger`.
- URL-driven filters/search wrap controls and results in `PendingScope` /
  `PendingContent` (`components/dashboard/pending-scope.tsx`): same-route navigations keep
  the old results on screen, so they must visibly dim while reloading.
- Never compute per-product stock in a loop (`getInTransit` per row): use
  `getBatchLocations` for lists.

## Adding a feature

1. Server Action in `actions/<feature>.ts` (guard + validate + revalidate).
2. Page in `app/(dashboard)/<feature>/` (+ nav entry in `lib/nav.ts`).
3. Client interactivity in `components/<feature>/` ('use client').
4. A `loading.tsx` next to the page (see "Loading states").
