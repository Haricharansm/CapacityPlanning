# Saxon capacity planning demo

A self-contained React, TypeScript, and Vite demo for Bill Schmude. The Sussex and Elkhorn calendars, forecasts, orders, and staffing rosters are synthetic. The app uses a text Saxon wordmark because a supplied logo was unavailable.

## Launch the dashboard with local AI

Use Python 3.10+, Node.js 20.19+ or 22.12+, and a recent [llama.cpp release](https://github.com/ggml-org/llama.cpp/releases) for your OS. Download the [Qwen2.5-1.5B-Instruct Q4_K_M GGUF model](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf) (about 1.1 GB). Keep the model file on your machine.

1. In one terminal, start the model using your downloaded executable and model paths.

   ```sh
   llama-server -m /path/to/qwen2.5-1.5b-instruct-q4_k_m.gguf --host 127.0.0.1 --port 8089 -c 8192 --parallel 1 --no-webui
   ```

2. In a second terminal, from the project folder, build and serve the app.

   ```sh
   npm ci
   npm run build
   python ai_server.py
   ```

3. Open [the local dashboard](http://127.0.0.1:3000/#assistant) and try **Which peak-week option meets every due date?**

The Python server uses the standard library and forwards only the question and the dashboard’s generated synthetic planning context to the local model. The scheduler remains the source of truth. AI responses can vary, so compare any figures with the dashboard. After dependencies and the model are downloaded, the app runs offline without credentials, SAP, or a hosted AI API.

For dashboard-only development, run `npm run dev`. The AI panel requires the Python server. If you have the earlier standalone HTML ZIP, it still runs the dashboard offline, while this source checkout includes the new AI feature.

## Five-minute walkthrough

1. **0:00–1:00 · Current plan.** Open Sussex → Peak Week. The 142,000-unit forecast includes 125,000 units committed across five orders. Converting needs 120 line-hours against 100 available. Inspect SO-1042 and SO-1056 to see the missed Monday and Friday deadlines.
2. **1:00–2:00 · Prebuild.** Switch to Prebuild in prior week. Sussex moves 20 line-hours of SO-1056 and carries 20,000 units into peak. Friday’s order recovers. SO-1042 still misses Monday because only 20 converting line-hours are open that day. Use **View prior week** to find the prebuild on Friday, Dec 4.
3. **2:00–3:15 · Extra shift.** Return to Peak Week and select Add a converting shift. The Monday 12:00–17:00 shift across five lines adds 25 line-hours. Two operators per line require 10 people for five hours, or 50 incremental labor-hours. Six are available, so four more people must be assigned. Both late orders recover in the schedule if the shift is fully staffed.
4. **3:15–4:15 · Trace an order.** Select SO-1042 and flip through Film production, Printing, and Converting to follow the sequence. Use the comparison to weigh inventory against peak labor and due-date recovery.
5. **4:15–5:00 · Compare plants.** Switch to Elkhorn and Current plan. Its 48 peak converting line-hours fit into 60 hours, and all three due orders complete on time. Select Reset demo to restore Sussex, Peak Week, and Current plan.

## Scheduling rule

Within each release week, normal batches run before eligible advance work. The engine sorts normal batches by priority, due timestamp, then order ID. It reserves the earliest available hourly line slots after each preceding stage finishes. Converting can split across hours, days, and parallel lines. A partially prebuilt order has two batches, and its projected completion is the later of their finish times. The model marks a due order at risk when completion falls after its due timestamp.

Planning load assigns each batch to its intended production week. The schedule can carry unfinished work into the next week. Committed volume remains in the customer due week even when production moves. An extra shift assumes full coverage for delivery projections and shows the roster gap in staffing.

## Demonstrate the SAP planning handoff

1. Open **SAP handoff** and import the demo snapshot. Review the demand forecast, committed sales schedule lines, and associated open planned production. Committed quantities are included in the forecast.
2. Select SO-1042 in Sussex. Follow its film, print, and converting operations to the synthetic work-center records, then use **Open order in schedule** to inspect it. You can also ask about SO-1042 from any displayed week. Explicit synthetic order IDs return calculated due dates, finish dates, and scenario outcomes directly; general planning questions use the local AI.
3. Try **Prebuild in prior week** to preview the planned-order split and prior-week BOM coverage. Try **Add a converting shift** to preview the capacity intervals and see the staffing approval requirement.
4. Confirm the extra operators and approve the simulated proposal. Choose an SAP response and select **Refresh and reconcile** to compare the proposal with the simulated read-back, including accepted, rejected, and superseded outcomes. Reload the baseline snapshot to try another approval.

The demonstration runs from synthetic planning fixtures in the browser. It does not use SAP credentials, call SAP, or modify its records. Stock coverage is a synthetic finished-unit equivalent check. The planner's scenario projections stay separate from the simulated approval and read-back, so a rejected record does not silently change the production forecast. Confirm the customer's SAP edition, PP/DS use, planning objects, and labor system before implementing a live adapter.

## Showcase the production stress tests

Open **Stress tests** for a Sussex peak-week comparison with Elkhorn receiving capacity. The sandbox uses the same finite-capacity planner as the dashboard. It keeps those experiments separate from the main plan and the SAP baseline snapshot.

| Stress test | Demo result |
| --- | --- |
| **Line downtime** | The outage removes four Monday line-hours. Friday recovery restores weekly capacity to 121 hours, but SO-1042 still misses its Monday deadline. Monday recovery protects SO-1042 while leaving a different order late. |
| **Late material receipt** | Ink availability constrains the printing operation for SO-1047. Waiting until after Thursday's printing shift pushes delivery past the deadline. An approved substitute releases printing in time. |
| **Elkhorn transfer** | A peak-week transfer overloads Elkhorn (75 load hours against 60). Releasing the order in the prior week with two Friday overtime line-hours protects SO-1056 without making an existing Elkhorn order late. The model reserves two setup hours on a converting line and adds 24 elapsed hours after production for transport. Freight is a synthetic $650 assumption. |

Select a recovery row to inspect the affected order, production routing and changed projected delivery dates. Use **Review SAP changes** to see the specific synthetic work-center, purchase order, component, planned order or stock transfer record. Confirm any recovery shift staffing and simulate approval and reconciliation. These comparisons and approvals use synthetic records and make no SAP calls.
