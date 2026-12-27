# Frontend migration and host reliability

Accepted direction: 2026-11-15. React, TypeScript and Vite replace the main dashboard's manual DOM updates. Python retains printer sessions, inventory, credentials, file dispatch and command guards. Setup and OBS routes remain available. Production builds are included so the operator needs Python, not a Node development server.

## State contract

- One fleet client owns polling, cancellation, timeout and reconnection. UI modules consume the same validated snapshot. Cached reads never update source observation times.
- Dashboard-host availability is separate from each printer's last reported connection and job state. Losing the host preserves last-known values with advancing age; it does not fabricate six printer failures or zero running jobs. A single host issue is actionable.
- Network, authentication, server-response, contract-validation and display errors have distinct messages. Display exceptions do not rewrite device status.
- Stable CI keys preserve mounted cameras, focused controls and in-progress form edits across polling. Cameras remain on demand and release when hidden or unmounted.
- Motion-producing requests retain existing target/job/revision/file guards, explicit confirmation and no automatic retry. Frontend migration must not enable controls or command physical printers during verification.

## Delivery and test scope

The accepted browser/OBS and printer-command interfaces remain the test seams. Add fleet-client tests for host loss/recovery, true source aging and malformed responses; UI tests cover a complete card/dialog workflow, stable camera elements and retained form input. Existing Python contracts continue to govern machine operations.

Move fleet, attention, printer detail, file review/start, equipment, service relationships, activity and OBS link management into the application. Keep legacy assets available during migration. Package compiled assets with the Python server and test the real serving routes.

A managed launcher starts one detached local host, records private instance metadata/logs, detects an already running matching host, and offers status/stop/restart. It must remain alive after the launching terminal closes. Stop requires a local-only instance token and must only stop this dashboard host; it sends no stop to printers. Login-start registration and public exposure are outside this increment.

## Release evidence

Required: TypeScript/build checks; meaningful frontend tests; Python regressions; browser checks at desktop and phone width; simulated file start; live read-only fleet/camera verification; detached-host start/reuse/stop with an empty test configuration. Keep real connection settings, recordings and runtime instance metadata out of version control.


### Verified implementation — 2026-11-15

React/TypeScript/Vite now serve the primary `/dashboard.html` entry from included production assets. The original page is available at `/dashboard-legacy.html`. Setup, status overlays and toolpath routes remain available. Python still owns source freshness, machine sessions, inventory, command persistence, permission checks and print-file dispatch.

- Build/type checks passed; 8 frontend tests across 6 files passed. Tests cover validated host snapshots, loss/recovery, true aging, ignored old requests after restart, camera element continuity, preserved equipment drafts, explicit print confirmations, uncertain-start lockout and browser transport invocation.
- Full Python run completed 80 cases: 76 passed, 4 existing OpenSSL-dependent integration skips. All 6 root JavaScript test files passed. Additional final managed-host and navigation runs passed after local-only binding and private-path normalization updates. Compiled JS/CSS were fetched through the real handler.
- A detached host survived its launcher exiting, reused its matching instance, rejected an uncredentialed stop and stopped through its local instance token. The integration test used an empty isolated configuration. Browser testing stopped/restarted another isolated host: last-known printing count remained visible, one host issue appeared, and polling recovered automatically.
- The browser completed file review, both confirmations and an observed print start against simulation only. Simulated resume cleared the single attention issue and displayed green zero/all-clear. Desktop and 390px phone layouts were inspected; the phone had no horizontal overflow. Detail, equipment, activity, service and OBS pages rendered.
- Live read-only verification showed all six configured printers online, two reporting printing and four ready/finished at the observation time. The A1 Mini camera decoded a 1680×1080 frame and its job advanced while the camera remained mounted. Real printer controls, uploads and starts were not exercised or enabled during this increment. Existing hardware-qualification limits remain.

Operational limits: the managed launcher is local-only and does not register startup at login; existing password-protected `server.py --lan` remains the phone-access path. Keep the port used by existing OBS sources. No dependency installation or Node server is needed for ordinary operation. This increment has not been committed or pushed.


### Integrated connections and dialog repair — 2026-11-15

Connections & setup is now a native dashboard view. Add printer, printer details and equipment records open the appropriate connection form in the same application. Saved addresses, live status, verified native/Ethernet links, discovery, equipment records and OBS navigation share its layout. Discovered printers are reviewed before saving. Existing families, camera options, masked credentials, connection tests and removal confirmation retain the established Python APIs. Simulation cannot read saved connections or invoke discovery or connection changes.

Existing `/setup.html` bookmarks open `/dashboard.html#connections`. Classic tools remain at `/setup-legacy.html` for troubleshooting. No connection or machine-command API changed.

The disappearing equipment editor was reproduced: periodic refreshes duplicated printer dialogs and stacked their backdrops. Details, file review and equipment editing had reused an identical sibling React key. Namespaced identities repair those three dialogs. A regression reproduced six dialogs after four refreshes before the fix; afterward exactly two remain with draft edits preserved, and closing them leaves none. The live browser maintained the expected two dialogs through repeated updates with the dashboard behind them.

Zero-count summaries no longer render hover/focus previews, including when a visible group's count changes to zero. Click behavior and the green all-clear state remain.

Validation: 15 frontend tests across eight files, build/type checks, 80 Python cases (76 passed; four existing OpenSSL-dependent skips), and six root JavaScript files passed. Fake transport covered discovery/review/save/removal, saved credentials, advanced settings and simulation isolation. Live browser checks covered old setup bookmarks, dialog stability, zero previews and the 390px connection form. No live connection edits, tests, removals, uploads or physical printer commands were performed.
