# Saxon capacity planning demo

A self-contained React, TypeScript, and Vite demo for Bill Schmude. The Sussex and Elkhorn calendars, forecasts, orders, and staffing rosters are synthetic. The app uses a text Saxon wordmark because a supplied logo was unavailable.

## Launch locally

Open `Saxon-Capacity-Planning.html` from the distribution ZIP in a browser to run the compiled demo offline. The ZIP also includes the editable project.

To work from source, use Node.js 20.19+ or 22.12+ and run these commands from the extracted folder.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Run `npm run build` for a production build or `npm run preview` to serve it locally. The app executes entirely in the browser, with no SAP connection, backend, credentials, or live AI. The npm install step for source development uses the package registry.

## Five-minute walkthrough

1. **0:00–1:00 · Current plan.** Open Sussex → Peak Week. The 142,000-unit forecast includes 125,000 units committed across five orders. Converting needs 120 line-hours against 100 available. Inspect SO-1042 and SO-1056 to see the missed Monday and Friday deadlines.
2. **1:00–2:00 · Prebuild.** Switch to Prebuild in prior week. Sussex moves 20 line-hours of SO-1056 and carries 20,000 units into peak. Friday’s order recovers. SO-1042 still misses Monday because only 20 converting line-hours are open that day. Use **View prior week** to find the prebuild on Friday, Dec 4.
3. **2:00–3:15 · Extra shift.** Return to Peak Week and select Add a converting shift. The Monday 12:00–17:00 shift across five lines adds 25 line-hours. Two operators per line require 10 people for five hours, or 50 incremental labor-hours. Six are available, so four more people must be assigned. Both late orders recover in the schedule if the shift is fully staffed.
4. **3:15–4:15 · Trace an order.** Select SO-1042 and flip through Film production, Printing, and Converting to follow the sequence. Use the comparison to weigh inventory against peak labor and due-date recovery.
5. **4:15–5:00 · Compare plants.** Switch to Elkhorn and Current plan. Its 48 peak converting line-hours fit into 60 hours, and all three due orders complete on time. Select Reset demo to restore Sussex, Peak Week, and Current plan.

## Scheduling rule

Within each release week, normal batches run before eligible advance work. The engine sorts normal batches by priority, due timestamp, then order ID. It reserves the earliest available hourly line slots after each preceding stage finishes. Converting can split across hours, days, and parallel lines. A partially prebuilt order has two batches, and its projected completion is the later of their finish times. The model marks a due order at risk when completion falls after its due timestamp.

Planning load assigns each batch to its intended production week. The schedule can carry unfinished work into the next week. Committed volume remains in the customer due week even when production moves. An extra shift assumes full coverage for delivery projections and shows the roster gap in staffing.
