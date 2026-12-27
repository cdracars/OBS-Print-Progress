# Equipment notes and routine controls

Pause, resume and cancel act on an existing job. Determine their availability from adapter support, a fresh online observation, lifecycle and job state. Do not require users to re-enter equipment documentation or enable a separate permission switch. Keep printer/job identity checks, dispatch refresh where supported, command recording and no automatic retries. Cancel retains its confirmation. Starting a new file retains the separate file-printing opt-in and file/bed checks.

The equipment register originally enrolled connection settings with empty evidence fields. That did not mean the workshop lacked equipment documentation. Existing equipment notes must be reused, with provenance, rather than asking the operator to recreate them.

Place a private `equipment-notes.json` beside the inventory database to bind existing notes:

```json
{"root":"/path/to/equipment-notes","printers":{"printer-alias":"printers/unit/unit.md"}}
```

Only explicitly mapped files are read. Scalar frontmatter fields `model`, `firmware`, `interface`, `controller_host`, `build_volume` and `last_updated` appear in printer details and the equipment editor. They refresh from the source on fleet reads; operator notes remain separate and unchanged. The source path is relative to the bound root. Missing or malformed notes do not block routine controls or invent current printer state. Notes cannot grant physical qualification. Paths outside the bound root, Dracars Vault and `.local` are excluded. References inside notes are never followed. Network settings, credentials and note bodies are not ingested.

Back up this private binding with the private printer configuration; it is ignored by Git and cannot be served as a static asset. Simulation has its own inventory directory and does not inherit this binding. Inventory export includes the displayed metadata; restoring the source connection requires the private binding separately.

## Verification, 2026-12-27

The regression first failed with `actions=[]` for a fresh paused job when notes were empty and the manual control flag was false. It now offers resume/cancel, dispatches resume once and confirms it only after observing the same job printing. Wrong identities/jobs, invalid job states, stale/offline readings and maintenance restrictions remain blocked. No physical printer command was sent during verification.

The frontend workflow test clicks Resume directly, checks the exact printer/job request and displays existing source metadata. All 19 frontend tests and the production build passed. Python discovery ran 84 cases: 80 passed, four existing integration skips. Focused source-update, path-exclusion and static-asset privacy checks passed; existing dashboard-link and fleet-view JavaScript tests passed.

Equipment documentation is reused as documentation, rather than presented as a fresh measurement or a hardware qualification result. The private source binding remains outside the public source backup.
