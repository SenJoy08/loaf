# loaf. — life, one slice at a time.

**Big goals. Small slices.** Loaf is a local-first productivity workspace that turns campaigns into a cozy noir detective board. Plan work visually, investigate your tasks, and earn progression by completing real work.

**Current checkpoint:** Windows local desktop beta candidate (0.2.0, SQLite schema v13; 25 December 2026). This is an unsigned prerelease, not a signed installer or a production release.

## Download and run Loaf (Windows)

**[Download Loaf for Windows — Releases](https://github.com/SenJoy08/loaf/releases)**

The newest release will be listed here when its Windows build completes. [Previous verified V0.2 beta (preview 1)](https://github.com/SenJoy08/loaf/releases/tag/v0.2.0-preview.1) is available while preview 2 builds. Preview 2 includes the walkthrough and attachments.

### Quick start (no coding or installation needed)

1. Open the Releases page above and select the newest **Loaf Windows beta** prerelease.
2. Expand **Assets** and download `loaf-windows-x64.exe`. Do **not** download the automatically generated Source code ZIP or TAR.GZ unless you want to develop Loaf.
3. Save the EXE somewhere easy to find, such as `Documents\Loaf`. Double-click it to start.
4. Loaf is an unsigned beta, so Windows may display a publisher or SmartScreen warning. Verify you downloaded it from this exact GitHub repository and optionally check the SHA-256 checksum below. Run it only if you trust the source; do not disable Windows security protections.
5. On Windows 10/11 x64, Microsoft Edge WebView2 Runtime is required. If Loaf reports that the runtime is missing, install the official [Evergreen WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), then reopen Loaf.
6. Start by creating a Slice for something you need to do, or a Loaf for a larger goal. Try the example Investigation Board to learn how cards move, and open Settings for available help.

No Node.js, npm, Rust, Git, account or login is required to use the downloaded EXE. It is portable; no installer or administrator privileges are required in the normal case. Workspace data is saved locally, separately from the executable.

### Updating or closing Loaf

- To fully exit: right-click Loaf in the Windows system tray and choose **Quit Loaf**, if the version includes tray support. Otherwise close its window.
- Before upgrading, use **Settings → Export local data** (or **Create recovery copy** when available). Quit Loaf, download the new executable, and replace the older EXE. Keep your backups and do not downgrade after a database migration.
- The current public Windows build is a tester preview, not a signed production installer. Features may vary by release.

### Optional: verify your download

Download `SHA256SUMS.txt` from the **same release** as the EXE, then open PowerShell in the download folder:

```powershell
Get-FileHash .\loaf-windows-x64.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

Compare the hexadecimal hashes (capitalization is irrelevant). If they differ, discard the download and obtain it again from the official release.

### Need help?

If the executable does not start, ensure you downloaded the EXE rather than the source archive, check that WebView2 Runtime is installed, and confirm there is not already a running Loaf instance in the system tray. For a reproducible issue, [open a GitHub issue](https://github.com/SenJoy08/loaf/issues) including the release version, Windows version and a description or screenshot of the problem. Do not attach private tasks, notes or backup databases.



## What works today

- **Investigation Board:** full-window cork canvas with paper case files, red threads, prerequisite arrows, light/dark agency themes, and contextual floating controls.
- **Loaves, Slices and Crumbs:** campaigns, tasks and subtasks; move entire campaigns, organize the Bread Basket, archive campaigns automatically when every Slice and Crumb is complete, keep completed campaigns on the grid if desired, and manage task dependencies.
- **Brain Dump and Inbox:** deterministic local parsing of dates, deadline times, estimated minutes and campaign tags; uncertain entries are held for review. Undated tasks stay undated and are eligible for calendar proposals.
- **Recipes:** seven built-in templates, reusable custom templates, editable previews, multi-session tasks, and separate prerequisite chains.
- **Calendar:** assisted seven-day plans, saved availability and commitments, approve/undo, locked sessions, Fix My Day recovery, and an hourly grid with real pointer dragging and shared date/time pickers.
- **Recurring Slices:** independent daily or weekly tasks that create their next occurrence only when completed.
- **Agency progression:** earned XP, difficulty, fixed reward sharing between Slices and Crumbs, levels, ranks, and daily streaks; completion/reopening is tracked without duplicate rewards.
- **Notes:** searchable local field notes with lightweight Markdown, links to Loaves/Slices/Crumbs, and optional draggable Investigation Board cards. New note assignments list active cases only; existing historical links remain available and searchable. Notes are not scheduled or rewarded.
- **Desktop island:** optional compact always-on-top Windows pill; hover to reveal the current and next approved session, progress, inspect and quick capture. Drag the pill, double-click to open the main window, right-click for controls.
- **Global capture (local development):** Ctrl + Alt + Space opens a standalone Quick Capture window while Loaf is running, even when the main workspace is minimized. Choose Ctrl + Alt + L or disable the shortcut in Settings. Save a Slice or Brain Dump without switching to the board; uncertain items go to Inbox. The island + Slice button also opens this window.
- **Focus room:** countdown, stopwatch and configurable Pomodoro. Attach a Slice or work unassigned, pause/resume, manually advance breaks, and collapse the timer to the desktop island. Timer expiry does not award XP or complete tasks automatically.
- **Windows desktop integration:** close to the system tray, double-click to reopen, quick capture and island from the tray menu, explicit Quit Loaf, opt-in sign-in startup, and opt-in native reminders with quiet hours and snooze.
- **Local storage:** transactional SQLite on desktop, browser-local preview storage, versioned migrations and local JSON export and verified SQLite recovery copies. No account, AI, cloud or social service is required.

## Developer setup — run from source on Windows

Requirements: Node.js 24, npm, Rust stable with the Windows MSVC toolchain, Visual Studio C++ Build Tools (Desktop development with C++), and Microsoft Edge WebView2. See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

From the directory containing package.json:

```powershell
npm ci
npm run check
npm test
npm run build
npm run tauri -- dev
```

For a standalone **unsigned debug** executable (no installer):

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked
npm run tauri -- build --debug --no-bundle
.\src-tauri\target\debug\loaf.exe
```

Quit previous Loaf builds from the tray or Settings before launching (closing the window may leave Loaf running). Do not use older builds after the database migrates to v13. Launch in a normal Windows terminal so the app can write its app-data directory. Export local data in Settings before an upgrade; older binaries may not read newer schemas.

For a **browser-only development preview**:

```powershell
npm run dev
```

Open http://127.0.0.1:1420. Browser data is separate from the native SQLite workspace. The example board is isolated from real tasks.

## Using the board

| Action | Control |
| --- | --- |
| Pan | Drag empty cork or middle-button drag |
| Zoom | Mouse wheel over the board; Shift+wheel pans horizontally |
| Create | Right-click empty board space for New Slice, New Loaf or Apply Recipe |
| Move | Drag a card's top or pin; drag a folder to move its members |
| Inspect | Click a card or folder to open contextual actions |
| Link/unlink | Select a card, choose Link / unlink, then select the other endpoint |
| Dependencies | Edit prerequisites in the case file; blue arrows enforce completion order |
| Navigate | Bottom-right zoom, Fit, Arrange and Return to the latest interaction |
| Capture | Ctrl+K or Brain Dump from the header |

Completed campaigns automatically leave the active grid. Open Archive from the board or sidebar to inspect them, reopen a Slice/Crumb, or choose Keep on grid. A kept campaign can be archived again. Delete Loaf removes only the folder after confirmation; its tasks move to the Bread Basket.

Red decorative threads can be toggled independently of actual membership or prerequisites. Arrange resets visible placements; camera state is session-only.

### Brain Dump example

```text
Finish lab report tomorrow 5pm 45m
Review circuits @2026-12-28 23:59 60m #ECE
Ideas for the semester project
```

Campaign tags must refer to existing Loaves. Deadline times are not scheduled calendar blocks. Ambiguous dates, tags or potential duplicates go to the Inbox.

### Recipe example (Blank template)

```text
Step 1-1
Step 1-2
Independent task.
Step 2-1
Step 2-2
```

Each numbered group forms its own snake with a head connected to the Loaf; a terminal full stop makes a step standalone. Each preview step can specify the number of sessions and minutes per session. Successful creation resets the form.

### Progression rules

The initial system awards one XP per estimated minute, adjusted by difficulty (1–10, default 5; multiplier (5 + difficulty) / 10). Missing estimates default to 25 minutes. A fixed Slice family pool locks and is divided between the Slice and existing Crumbs on first completion. Reopening reverses the original share; recompletion restores it without duplicate XP or extra streak credit. The level threshold is 100 XP, and 15 net XP in a local day earns a streak day. Existing completed tasks are not retroactively awarded XP. Detailed rules and limitations are in the roadmap.

## Architecture and project files

- Svelte 5 / SvelteKit static frontend, TypeScript domain logic and repository adapters.
- Tauri 2 Windows shell, Rust and bundled SQLite.
- `src/` — frontend and domain modules.
- `src-tauri/` — native shell, storage, migrations, lockfile and app configuration.
- `static/` — approved character and interface assets.
- `tests/` — domain, repository and browser regression tests.
- [Product specification](docs/PRODUCT_SPEC.md), [architecture](docs/ARCHITECTURE.md), [design system](docs/DESIGN_SYSTEM.md), [character bible](docs/CHARACTER_BIBLE.md), [roadmap](docs/ROADMAP.md) and [contributor instructions](AGENTS.md).

## Verification and next milestones

Latest recorded checkpoint: Svelte check passed with zero errors/warnings; 80/80 frontend tests and 14/14 Rust tests passed; production frontend and standalone Tauri debug builds succeeded. Isolated Edge smoke passed, including numbered recipe branches, XP award/reversal/restart, and calendar approve/undo, locked recovery, restart and real pointer-driven Agenda/hourly grid editing. Shared date and time pickers are available in task capture/edit, recipes and calendar planning.

To repeat the isolated browser smoke with Microsoft Edge installed:

```powershell
npm run build
node tests/edge_board_smoke.mjs
```

Calendar cards open their task on click or show actions on right-click. Drag a saved flexible card across Agenda days to retain its time, or use the Hourly grid to change the time in 15-minute increments; lock and validation rules still apply. Scroll the Hour/Minute/AM-PM wheels to pick a time; choose dates from the miniature month calendar. The owner confirmed the v11 desktop archive and V0 preview; the new v12 notes migration and ordinary-profile restart still require owner verification. V0.1’s island opens from the Island button; close it via × or close the main application. Owner confirmed the desktop focus and tray workflows; a clean Windows tester installation and multi-monitor/DPI edge cases still need verification. Automatic background recovery, session-level work tracking, recurring calendar commitments, session analytics, assessment/boss mechanics, rest-day/freeze rules, achievements, signed installers and additional platforms remain future milestones. Cloud sync, AI and social features are deliberately deferred.

See [ROADMAP.md](docs/ROADMAP.md) for the full chronological development and test record. The approved artwork and product decisions are retained. No public redistribution license has been specified.

## Backup and recovery

Settings offers two different local backups:
- **Export local data**: readable JSON for inspection and portability. No automatic JSON import is implemented.
- **Create recovery copy** (Windows): creates a standalone, transactionally consistent SQLite image alongside the existing workspace and verifies SQLite integrity and the saved revision. Copy this file to a separate trusted storage location. It contains private workspace data; do not upload it publicly.

A recovery copy does not replace the live workspace. If recovery is required, first **Quit Loaf** from the tray, preserve the entire existing app-data directory separately (including any SQLite journal/WAL files), then place a copy of the desired verified recovery image in that directory named loaf.sqlite3. Never overwrite the only copy of any database. Move old DB sidecars out with the old database before starting Loaf. Restore only to a compatible schema and confirm tasks, board positions, notes, XP and schedule after reopening. Local timer, startup, shortcut and notification preferences are separate, not in the SQLite image. A guided restore UI is deferred.
### Local note attachments
Right-click the note body to insert a clickable HTTP(S) hyperlink, paste a clipboard image/file, or choose files. Ctrl+V also accepts clipboard images/files and standalone web links. A note can contain up to 20 regular files, 20 MiB each; Explorer paste is limited to 40 MiB per batch. Images can be viewed on demand; PDFs and other formats can be saved as copies and opened using your preferred application. Files stay local. Browser preview is constrained by browser storage quota; use the Windows app for larger documents.

SQLite schema v13 stores attachment bytes separately from note metadata. The JSON export and SQLite recovery copy include them. Removing an attachment or deleting its note removes the local attachment data after the note is saved. Export or make a recovery copy before upgrading from earlier releases.

### Getting started
Loaf opens a 12-step guided walkthrough on its first main-window launch. Follow the highlighted navigation and try the example tasks, calendar, focus timer, desktop island and notes without changing your real workspace. Skip or finish any time, and replay it from **Settings → App walkthrough**. The practice timer and attachments are simulated locally; no actual files are read or saved by the guide.
