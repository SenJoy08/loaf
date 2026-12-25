# Design system — Modern Cozy Noir
## Direction (agreed)
Balanced modern productivity UI and detective accents, cozy/comforting, witty/playful. Flat hand-drawn emotive bread art, no rubber-hose distraction. Soft diffuse shadows inspired by Huddl's depth, not a visual copy of its interface. Light and dark have distinct atmospheres but shared structure. Grain and physical textures localized. Minimal configuration; theme/sound/reduced motion/functional preferences only. Small portraits in task lists; contextual illustrations on interaction. Clear standard action labels, Loaves/Slices/Crumbs plus short detective messages. No excessive decoration, no mandatory lore.

## Provisional tokens (light / dark)
Background #F8F1E5 / #211D19; surface #FFFAF2 / #2D2722; secondary #EFE3CF / #383029; text #382C25 / #F1E5D2; muted #79695C / #B6A797; accent #B77C43 / #DBA363; success #657D59 / #9EBA8B; urgency #A54D43 / #D47D72. Use contrast-tested darker action fill when needed. Spacing 4/8/12/16/24/32; radius 10/16; soft layered shadow, strongest island and dialog. Validate contrast, focus and reduced motion at implementation.
Proposed type: Inter everyday, Fraunces headings, IBM Plex Mono case labels (local licensed fonts; system fallback in starter). Do not make task text typewriter.
## Components
Collapsible sidebar + pin; Today default; contextual right panel; compact top-right progression; active island with capture and timer. Quick capture title only required, optional details collapsed; brain dump uses bulk input with ambiguity review. Tasks compact and expandable, board cards more thematic. Use character art on cards, not calendar/settings. Task state icon + text not color alone. Completion stamp while remaining visible on board. Sounds off/on optional; short clicks/paper; no music; no constant animation.
## Assets
Use unchanged approved bundle (Library asset library). Static WebP extracts are prototype-ready; small sheet crops, edge artifacts, non-seamless textures, nonregistered expression frames remain known limitations. Character bible and original ZIP retained separately; bundled subset and source provenance in static/assets. No runtime AI or uploaded file store. Doughfather revised flat cap/beige polo/argyle, moustache/cigar, no tie/suit. Do not regenerate without review.
## Responsive and platform
Desktop maximized first, restore bounds, compact mode; sidebar pin and right panel. Native chrome retains expected controls and accessibility; do not fake nonfunctional window buttons in web. Android later bottom tabs with central capture; full core feature access, execution-first. Browser shell uses provisional visual design for review, not Figma-final specification.

## Approved refinement (owner decision, 21 December 2026)
- Modern, compact navigation surrounding immersive physical workspaces; not a fully skeuomorphic app shell.
- Textured cork investigation board with free card movement, zoom, fit-to-view, panning and red-thread visual connections. Decorative edges are not dependencies.
- Distinct visual hierarchy: large manila Loaf folder and boss portrait; pinned Slice case file with Polaroid mugshot; smaller Crumb sticky note with its own portrait, attached to a parent. All controls and state labels remain legible.
- Midnight Agency: dimly lit detective office, deeper walnut and charcoal-brown surfaces, amber lamp-like lighting on cork and warm paper cards. Morning Agency stays lighter, tactile and bright.
- Exact spacing, grain, lighting and placement are prototype implementation choices; use the approved character artwork without regeneration. Full persistent Loaf/Crumb entities, canvas graph and dependency model follow their own roadmap gates.


## Owner refinement (22 December 2026)
- Right-click on the cork canvas for direct positional Slice capture. Free camera drag on empty cork or middle mouse over the board at any zoom; Fit recovers scattered evidence. Keep the enlarged card-top drag handle for individual movement.
- Completion uses a large diagonal burgundy-red APPREHENDED stamp across the entire board card, with paper/ink character and readable case state/controls; the portrait itself remains unmodified. The dossier retains readable task data.

## Owner refinement (24 December 2026) — desktop island
- Chosen hybrid: Toast Strip (184×36 logical resting pill, 104×36 idle) + Timeline (312×150 logical expanded panel). Hover expansion reveals current/upcoming approved session, remaining minutes/progress, next eligible session and capture/inspect controls. Short hover delay; mouse-away collapse. Drag the strip; double-click opens main; right-click reveals controls; Escape collapses. Light/dark share geometry. The countdown reflects scheduled time, not a focus timer.
- Native window shrinks with the pill, expands toward the top around its bottom-center anchor, clamps to the monitor work area, and persists position separately from SQLite. Near monitor edges the expanded window can shift to fit. Existing V0.1 position is converted on first restore.

- Island contour refinement: use one theme-aware 1.5 px inset rounded stroke with a 2 px transparent perimeter and clipped surface; native window includes that perimeter while retaining previous visible pill dimensions. Suppress Windows DWM frame stroke on supported versions; CSS supplies the entire outline.

- Follow-up owner screenshot invalidated the transparent-perimeter approach: the native compositor still showed a rectangular translucent surface/shadow around the CSS-rounded panel. Replaced transparency with an opaque WebView and real Windows rounded region at each size/DPI, plus nonclient shadow suppression. CSS stroke stays inset, no outer margin or browser title tooltip. This supersedes the earlier transparent-edge refinement.

- Owner requested a more squared-off island when the Windows outline remained visible. All states now use 6 logical px curvature in both CSS and native Win32 region, 3 px theme-aware outline, and an opaque backing matching the stroke. No size/interaction changes.

### Toolbar / Bread Basket refinement
Use the warm accent ink on simple rounded-outline action glyphs; retain accessible names and descriptive tooltips. The Bread Basket root uses a bespoke illustrated wicker basket and toasted bread rather than a campaign manila folder. Cleared unassigned work is recoverable from Archive, not erased. Island time labels use larger, heavier monospaced numerals.

### First-run walkthrough
Show the guided tour on first main-window launch and offer replay in Settings. Highlight real destinations with existing theme tokens; practice examples are isolated from the user's workspace and clearly labeled. Provide skip, back/next, step navigation and keyboard support. Explain available features and explicitly label deferred shared features.
