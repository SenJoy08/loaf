# loaf. — Product specification
Life, one slice at a time. / Big goals. Small slices.
Baseline: 21 December 2026. Requirements are agreed unless marked Proposed. This document supersedes older scope where platform priorities or customization differ.

## Purpose
Reduce task administration, not add a game to administer. Student-first personal utility and portfolio project, with a small friend-group beta. No runtime AI; no cloud-uploaded images/PDFs (local note attachments supported); no full lecture editor; no messaging, public social feeds or live collaboration. Zero recurring spend is a target within provider limits, not a guarantee.

## Release boundaries
- Desktop v0.1: Windows-first, offline personal workflow. Today, Bread Basket, quick capture, brain dump, personal Loaves/Slices/Crumbs, recipes, XP/levels, automatic investigation board, short notes, floating island, local calendar and rescheduling.
- Connected desktop: sync, website, Google Calendar, friends/shared Loaves, archive/trophies.
- Android APK follows working connected desktop; companion-first UX with full core capabilities eventually. Desktop for planning, phone for execution. Native Android quick-access features deferred. macOS/iOS not first release.
- Current shell is an implementation starting point, not desktop v0.1.

## Capture and tasks
- Compact form; title required, other fields optional (duration, deadline, priority, difficulty, Loaf, recurrence). Multiple entry points including keyboard shortcut and island.
- Brain dump: newline-separated entries; deterministic parsing for supported dates/durations/tags, create clear tasks automatically, ambiguous entries remain in Inbox with review; undo batch.
- Bread Basket: standalone actionable Slices, optionally assign to personal Loaf later; no forced categorization. Inbox is unprocessed captures/imports, not another copy of a task.
- Loaf = campaign, Slice = task, Crumb = subtask. Recurrence, dependencies, optional links, quick notes; list, calendar, board share identity. Completion via checkbox or timer; optional performance input, especially assessments.
- Duration suggestion from explicit input, similar recurring task history, difficulty and default. Difficulty 1–10 with suggested default/override. Recurring misses carry forward by default; proposed merge/skip overrides to avoid meaningless backlog.

## Recipes
Built-ins: exam preparation, assignment completion, learn a skill, personal project, daily routine, weekly revision, blank reusable recipe. Ask essentials, preview generated Slices, edit before/after creation, save modified recipe. Generate records, dependencies, estimated effort, board and proposed schedule; no semantic understanding. Example: subject, exam date, topics -> review/practice per topic, mock and revision. Never invent course content.

## Scheduler
Onboarding asks mode (manual, assisted, automatic), working hours, protected time, breaks, default duration, quiet hours, rest days and daily workload. Automatically fit eligible work according to chosen mode. Missed scheduled tasks automatically reschedule; Fix My Day fills today first and then subsequent days. Fixed events, locked sessions and protected time never moved. Preserve deadlines and original competitive scoring windows. Respect duration, dependencies, preferences, priority, split permission and minimum session length. Flag infeasible deadlines and lack of capacity, explain moves and allow undo. Never schedule beyond protected hours or workload cap. Morning/evening reviews optional; no forced ritual.
Local commitments first. Later Google Calendar OAuth, selected calendars, recurrence, rule-based metadata/title import, deduplication, incremental sync, cancellation and authorized writeback. No access to assignments not captured or imported.
Reminders: upcoming task, start due, deadline, collision, friend overtakes, streak risk and persistent until completed; cap repetition, snooze, quiet hours. Delivery guarantees depend on platform and running state.

## Investigation and notes
Automatically derive board from Loaves and Slices/Crumbs. Free node placement; support blank canvas, optional connections and short Markdown notes, clickable HTTP(S) links, and local file attachments with on-demand raster previews and save-copy for other formats. New note assignments list active Loaves and unfinished Slices/Crumbs only; historical links remain readable and removable. Distinguish decorative relationships from dependency edges (cycle check). Completed Loaf-assigned nodes remain visible with APPREHENDED stamp unless their campaign archives. Completed unassigned Bread Basket Slices and their Crumbs clear from active views and remain recoverable in Archive. Deletions and edits propagate; layout data separate from task record. No duplicated work.

## Progression
Numerical levels plus detective ranks; XP from estimated effort and difficulty, automatic and overridable. Assessment completion XP + configurable performance bonus. Partial XP for measurable progress or completed Crumbs within a fixed Slice reward pool; no double awards/reopen farming. Stable character assignment by difficulty and task type. Proposed difficulty tiers 1–2 Rookie Crumb, 3–5 Tony, 6–8 Sal, 9–10 Croissant; recurring Baguette; boss Doughfather. Confirm rules during implementation.
Streak = meaningful daily objective (threshold proposed, not final); rest days and earned freezes preserve it; otherwise current streak resets, longest retained. No global XP penalty for missed tasks. Rewards: ranks, achievements, archived mugshots, additional portraits, badges, permanent trophies. No separate currency/reward shop in baseline. Exact XP curve/rank names/thresholds not yet agreed. Loaf closed when required Slices complete by default; recipes/campaigns can define objective.
Archive drawer later: manila case files with boss, progress, score, date, result/placement and earned achievements; closed active Loaves auto-archive.

## Social (later)
Friends by username/request/accept/remove/block; private invite links with revocation. Host defines shared objectives, scoring windows and verification rules, locks after launch. Individual execution/schedule/progress; private personal extras never earn campaign points. Competitive and cooperative modes; creator chooses scoring format, default normalized completion/consistency/performance (proposed 50/30/20). Self-report, optional peer verification, no claims of proof. Detailed member-only generated activity, no personal notes/calendar. Archived standings and permanent trophies/stats. Periodic refresh on visible page, no realtime dependency. Define late-join, withdrawal, ties, cutoff, score amendments before release.

## Desktop UX
Today default, collapsible/pinnable sidebar: Today, Inbox, All Slices, Calendar, Investigation Board, Notes, Shared Loaves, Friends, Settings. Personal Loaves via board/all slices. Right contextual detail panel. Top-right compact XP/level/streak opens profile. Today contains tasks, appointments, active Loaves, overdue and capture; no stats-heavy home.
First launch maximized; restore size/position after change; compact mode toggle. Custom chrome with normal Windows controls. Tray behavior default keep running, ask onboarding; startup permission ask. Global capture opens separate quick capture/brain dump, no forced full window. External island active/approaching or shortcut, draggable safe above taskbar, remember monitor/position. Dedicated focus workspace and collapse-to-island; countdown/stopwatch/Pomodoro. Native/in-app notifications plus island. Offline/sync indicator only when needed. Sound optional, reduced motion respected.

## Owner refinement - deadline times and undated captures
Brain Dump and individual Slice capture accept an optional local submission/completion deadline time tied to a date. Estimated work duration is separate. A time without a date needs review; no implicit deadline should be invented. Undated captures must remain eligible for automatic calendar fitting once the scheduler exists, rather than forcing a deadline. The scheduler must respect existing protected/fixed/locked time, workload and dependencies; due date/time limits never silently move.
### Investigation interaction refinements (owner approved)
Investigation Board occupies the full application canvas beneath overlay navigation, contextual case-file actions and bottom-right camera tools. Return centers the latest board interaction at current zoom; right-click creates a Slice, Loaf or recipe campaign at the chosen spot. Select a card before linking or unlinking visual threads. Recipe steps permit configurable session count and minutes per session, with independently completable sequential Slices; actual calendar placement remains the scheduler's responsibility.
### Recipe sequence refinement (owner approved)
Blank recipe chains ordinary lines in their entered order. A line ending in a full stop becomes an independent task and does not interrupt the sequence between the other steps. Show the real prerequisite path as a snake on the Investigation Board, with root links for heads and standalone tasks. Reset the recipe form after successful campaign creation; saved reusable templates remain intact.
### Initial local progression (owner approved baseline)
Earn 1 XP per estimated minute at default difficulty 5, adjusted by (5+difficulty)/10 for difficulty 1–10. An undated/no-estimate Slice defaults to 25 minutes for scoring only; explicit XP override permitted, including zero. Every 100 XP unlocks a level; 15 net XP in a local day qualifies for the streak. Fixed parent/Crumb pool freezes at first completion; deterministic equal split over then-existing family, no additional rewards for new Crumbs in a locked pool. Reopening reverses, re-completing restores the original credited day, and prior completed work is not automatically backfilled. Starter rank thresholds, detailed achievements, assessment bonuses, rest days and freezes are subject to later refinement.

### Local calendar planning rules (owner decisions, 22 December 2026)
- Assisted by default: generate a proposal for review before applying it; no pre-filled availability or workload cap. The owner configures working hours, daily limit, breaks and rest days.
- Splitting is enabled by default; sessions from a split task must be at least 25 minutes. A whole shorter task may still be scheduled. Explicit per-task opt-out and actual calendar block persistence follow the preview.
- For a Slice with Crumbs, book the Crumbs' estimates, not the parent estimate. The parent is a manual verification/completion step. Uncompleted dependent tasks waiting for that parent stay blocked. Crumbs inherit the parent's deadline as an additional upper bound.
- Google Calendar remains in the connected-desktop milestone. The initial calendar is a local assisted proposal and must not claim saved appointments until approval/persistence is implemented.
