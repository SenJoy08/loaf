# loaf. — life, one slice at a time.

**Big goals. Small slices.** Loaf is a local-first productivity workspace that turns campaigns into a cozy noir detective board. Plan work visually, investigate your tasks, and earn progression by completing real work.

**Current checkpoint:** Windows desktop development preview (0.0.1, SQLite schema v9; 22 December 2026). This is an early development build, not a signed installer or a production release.

## What works today

- **Investigation Board:** full-window cork canvas with paper case files, red threads, prerequisite arrows, light/dark agency themes, and contextual floating controls.
- **Loaves, Slices and Crumbs:** campaigns, tasks and subtasks; move entire campaigns, organize the Bread Basket, close campaigns automatically when all members are complete, and manage task dependencies.
- **Brain Dump and Inbox:** deterministic local parsing of dates, deadline times, estimated minutes and campaign tags; uncertain entries are held for review. Undated tasks stay undated until the future scheduler can place them.
- **Recipes:** seven built-in templates, reusable custom templates, editable previews, multi-session tasks, and separate prerequisite chains.
- **Recurring Slices:** independent daily or weekly tasks that create their next occurrence only when completed.
- **Agency progression:** earned XP, difficulty, fixed reward sharing between Slices and Crumbs, levels, ranks, and daily streaks; completion/reopening is tracked without duplicate rewards.
- **Local storage:** transactional SQLite on desktop, browser-local preview storage, versioned migrations and local JSON export. No account, AI, cloud or social service is required.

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

Close previous Loaf builds before launching. Do not use older builds after the database migrates to v9. Launch in a normal Windows terminal so the app can write its app-data directory. Export local data in Settings before an upgrade; older binaries may not read newer schemas.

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

Latest recorded checkpoint: Svelte check passed with zero errors/warnings; 39/39 frontend tests and 4/4 Rust tests passed; production frontend and standalone Tauri debug builds succeeded. Isolated Edge smoke passed, including numbered recipe branches and XP award/reversal/restart.

To repeat the isolated browser smoke with Microsoft Edge installed:

```powershell
npm run build
node tests/edge_board_smoke.mjs
```

Native ordinary-profile v9 restart, progression persistence and export still require owner verification. The scheduler, calendar auto-placement, focus timer, assessment/boss mechanics, rest-day/freeze rules, achievements, signed installers and additional platforms remain future milestones. Cloud sync, AI and social features are deliberately deferred.

See [ROADMAP.md](docs/ROADMAP.md) for the full chronological development and test record. The approved artwork and product decisions are retained. No public redistribution license has been specified.
