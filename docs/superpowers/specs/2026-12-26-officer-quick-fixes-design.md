# Officer quick fixes (December 2026 feedback, part A)

Part A of the officers' December feedback. Parts B (Money info) and C (farm visit message, weekly report) get their own specs.

## 1. Officer filter on Farm visits (manager mode)

- The Farm visits page (`app/(drawer)/farmer-visits.tsx`) shows the officer picker in manager mode. It is the same component and shared selection as on the Cycles, Farmers and Orders tabs (`components/dashboard/officer-selector.tsx`, `useGlobalFilter`).
- Choosing an officer lists only that officer's visits. "All officers" lists everyone's, as today.
- Officer mode is unchanged: no picker, and only the officer's own visits.
- If the farm visit list endpoint can't filter by officer, add an optional `officerId` input to it in the backend (new-hope). It must only narrow results the caller is already allowed to see. No database change.

## 2. Sale order message: "(+-)" after each farm's average weight

In the sale order message (`components/orders/sale-order-card.tsx`), each farm's average weight line becomes `Avg: 1.92kg (+-)`. The other lines don't change, including total weights and total birds.

## 3. Edit bird type on a cycle

- A running cycle gets an "Edit bird type" action, with a picker of the organisation's bird types (the same list used when starting a cycle).
- Saving updates `cycles.bird_type` through the backend, checked with the same permissions as other cycle edits.
- If no update route exists, add one, with no database change. The current value is preselected; saving the same value does nothing.

## 4. Monthly DOC placement row overflow

- On the DOC placements screen (`app/(drawer)/doc-placements.tsx`), long rows go off screen. Each row's content must stay inside its card.
- Long names and numbers wrap or truncate with an ellipsis, and the full month row scrolls horizontally within its card if it can't fit.
- Check on the Pixel in portrait.

## Testing

- **Message format:** a script test that builds the sale order message for 2 farms and checks the `(+-)` on Avg lines only.
- **Officer filter:** a script or backend test showing that `officerId` narrows the list and can't widen it beyond the caller's own scope.
- **Typecheck and lint:** both clean.
- **Pixel:** screenshots of the Farm visits page (manager mode), the Edit bird type action and the DOC placements screen.

## Delivery

One app PR, plus a backend PR only if 1 or 3 need a route change. Nothing is merged or released until the user says so.
