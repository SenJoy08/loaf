# loaf. — life, one slice at a time.

**Big goals. Small slices.** Loaf is a local-first productivity workspace that turns campaigns into a cozy noir detective board. Plan work visually, investigate your tasks, and earn progression by completing real work.

**Current checkpoint:** Windows desktop development preview (0.1.0, SQLite schema v12; 22 December 2026). This is an early development build, not a signed installer or a production release.

## What works today

- **Investigation Board:** full-window cork canvas with paper case files, red threads, prerequisite arrows, light/dark agency themes, and contextual floating controls.
- **Loaves, Slices and Crumbs:** campaigns, tasks and subtasks; move entire campaigns, organize the Bread Basket, archive campaigns automatically when every Slice and Crumb is complete, keep completed campaigns on the grid if desired, and manage task dependencies.
- **Brain Dump and Inbox:** deterministic local parsing of dates, deadline times, estimated minutes and campaign tags; uncertain entries are held for review. Undated tasks stay undated and are eligible for calendar proposals.
- **Recipes:** seven built-in templates, reusable custom templates, editable previews, multi-session tasks, and separate prerequisite chains.
- **Calendar:** assisted seven-day plans, saved availability and commitments, approve/undo, locked sessions, Fix My Day recovery, and an hourly grid with real pointer dragging and shared date/time pickers.
- **Recurring Slices:** independent daily or weekly tasks that create their next occurrence only when completed.
- **Agency progression:** earned XP, difficulty, fixed reward sharing between Slices and Crumbs, levels, ranks, and daily streaks; completion/reopening is tracked without duplicate rewards.
- **Notes:** searchable local field notes with lightweight Markdown, links to Loaves/Slices/Crumbs, and optional draggable Investigation Board cards. Notes are not scheduled or rewarded.
- **Desktop island:** optional compact always-on-top Windows pill; hover to reveal the current and next approved session, progress, inspect and quick capture. Drag the pill, double-click to open the main window, right-click for controls.
- **Local storage:** transactional SQLite on desktop, browser-local preview storage, versioned migrations and local JSON export. No account, AI, cloud or social service is required.

## Windows tester preview

The [GitHub Releases page](https://github.com/SenJoy08/loaf/releases) contains the public [V0 prerelease](https://github.com/SenJoy08/loaf/releases/tag/v0.0.1-preview.1) (schema v11; does not include the newer local notes checkpoint). Download **loaf-windows-x64.exe** and optionally compare its SHA-256 with SHA256SUMS.txt. The standalone executable requires Windows 10/11 x64 and Microsoft Edge WebView2. It is unsigned, so Windows may warn about the publisher; verify the source and checksum before running. No developer tools are needed on a machine with WebView2. The repository and V0 prerelease are public. No user workspace data is included.

The Windows preview workflow builds on an isolated GitHub runner, tests the application, attaches the executable and checksum to a prerelease, and retains a build artifact. Maintainers can run it manually from Actions with a new unique tag such as v0.1.0-preview.2. V0 remains unchanged. V0.1 uses tag `v0.1.0-preview.1` and includes linked notes and the external island; release assets are available after its workflow succeeds.

## Run locally on Windows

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

Close previous Loaf builds before launching. Do not use older builds after the database migrates to v12. Launch in a normal Windows terminal so the app can write its app-data directory. Export local data in Settings before an upgrade; older binaries may not read newer schemas.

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

Latest recorded checkpoint: Svelte check passed with zero errors/warnings; 58/58 frontend tests and 6/6 Rust tests passed; production frontend and standalone Tauri debug builds succeeded. Isolated Edge smoke passed, including numbered recipe branches, XP award/reversal/restart, and calendar approve/undo, locked recovery, restart and real pointer-driven Agenda/hourly grid editing. Shared date and time pickers are available in task capture/edit, recipes and calendar planning.

To repeat the isolated browser smoke with Microsoft Edge installed:

```powershell
npm run build
node tests/edge_board_smoke.mjs
```

Calendar cards open their task on click or show actions on right-click. Drag a saved flexible card across Agenda days to retain its time, or use the Hourly grid to change the time in 15-minute increments; lock and validation rules still apply. Scroll the Hour/Minute/AM-PM wheels to pick a time; choose dates from the miniature month calendar. The owner confirmed the v11 desktop archive and V0 preview; the new v12 notes migration and ordinary-profile restart still require owner verification. V0.1’s island opens from the Island button; close it via × or close the main application. Native monitor/DPI, focus and always-on-top behavior need manual Windows verification. Automatic background recovery, session-level work tracking, recurring calendar commitments, focus timer, assessment/boss mechanics, rest-day/freeze rules, achievements, signed installers and additional platforms remain future milestones. Cloud sync, AI and social features are deliberately deferred.

See [ROADMAP.md](docs/ROADMAP.md) for the full chronological development and test record. The approved artwork and product decisions are retained. No public redistribution license has been specified.
