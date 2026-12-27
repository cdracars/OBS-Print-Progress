# Klipper remaining time

The dashboard previously read Klipper progress and print duration but never populated remaining time. The OBS overlay had its own estimate; the fleet dashboard did not share that path.

The Moonraker adapter now reads the current file's `estimated_time` metadata and subtracts `print_stats.print_duration`. Paused and other non-printing wall-clock time is excluded. If metadata is unavailable or its total estimate has been exceeded, remaining time falls back to `elapsed * (1 - progress) / progress`. This fallback is approximate because file progress is not time progress.

An unstarted job without usable metadata remains unknown. A completed job reports zero. Cancelled, standby and error states do not carry an old estimate. The API exposes the estimate source, and printer details explain it. This is a forecast, not a promised completion time.

Metadata is cached for the current filename and job token. A new execution of the same file refreshes it. Optional metadata failures do not mark the printer offline; missing metadata is retried at most once per minute. Both normal polling and the pre-command refresh use the same status normalization.

Validation: the original polling tests failed with a null remaining value. Regressions cover slicer estimates, paused duration, missing metadata, progress fallback, overruns, unknown/terminal states and a replacement job using the same filename. The combined Python run passed 84 tests with four existing integration skips. All 22 frontend tests and the production build passed. Live read-only verification showed a non-null slicer-based remaining estimate through the running fleet API. No physical printer command was sent.
