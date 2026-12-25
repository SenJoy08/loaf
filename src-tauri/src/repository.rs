use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
    time::Duration,
};

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    id: String,
    title: String,
    created_at: String,
    due: Option<String>,
    minutes: Option<i64>,
    completed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    loaf_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    parent_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    repeat: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    due_time: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    difficulty: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    xp_override: Option<i64>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Loaf {
    id: String,
    title: String,
    created_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    keep_on_board: Option<bool>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Workspace {
    version: i64,
    tasks: Vec<Task>,
    theme: String,
    pinned: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    loaves: Vec<Loaf>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Point {
    x: f64,
    y: f64,
    #[serde(default, skip_serializing_if = "is_false")]
    absolute: bool,
}
fn valid_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10
        || b[4] != b'-'
        || b[7] != b'-'
        || b.iter()
            .enumerate()
            .any(|(i, c)| i != 4 && i != 7 && !c.is_ascii_digit())
    {
        return false;
    }
    let y = s[..4].parse::<u32>().unwrap_or(0);
    let m = s[5..7].parse::<u32>().unwrap_or(0);
    let d = s[8..].parse::<u32>().unwrap_or(0);
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let max = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        _ => 0,
    };
    y > 0 && d > 0 && d <= max
}
fn valid_time(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 5
        && b[2] == b':'
        && b.iter()
            .enumerate()
            .all(|(i, c)| i == 2 || c.is_ascii_digit())
        && s[..2].parse::<u8>().is_ok_and(|h| h < 24)
        && s[3..].parse::<u8>().is_ok_and(|m| m < 60)
}
fn is_false(value: &bool) -> bool {
    !*value
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InboxEntry {
    id: String,
    raw: String,
    reason: String,
    created_at: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct RecipeStep {
    id: String,
    title: String,
    minutes: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sessions: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    after: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    repeat: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct Recipe {
    id: String,
    title: String,
    steps: Vec<RecipeStep>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct RewardShare {
    task_id: String,
    xp: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct RewardPool {
    root_id: String,
    budget: i64,
    shares: Vec<RewardShare>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct RewardEvent {
    id: String,
    task_id: String,
    root_id: String,
    title: String,
    day: String,
    occurred_at: String,
    delta: i64,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct Progression {
    version: i64,
    pools: Vec<RewardPool>,
    events: Vec<RewardEvent>,
}
impl Progression {
    fn validate(&self, tasks: &[Task]) -> Result<()> {
        if self.version != 1 {
            return Err("Invalid progression version".into());
        }
        let mut shares = BTreeMap::new();
        let mut roots = BTreeSet::new();
        for p in &self.pools {
            if p.root_id.is_empty()
                || !roots.insert(&p.root_id)
                || !(0..=2160).contains(&p.budget)
                || p.shares.is_empty()
            {
                return Err("Invalid reward pool".into());
            }
            let mut total = 0;
            for share in &p.shares {
                if share.task_id.is_empty()
                    || !(0..=p.budget).contains(&share.xp)
                    || shares
                        .insert(&share.task_id, (&p.root_id, share.xp))
                        .is_some()
                {
                    return Err("Invalid reward share".into());
                }
                total += share.xp;
            }
            if total != p.budget || !p.shares.iter().any(|s| s.task_id == p.root_id) {
                return Err("Unbalanced reward pool".into());
            }
        }
        let mut active = BTreeSet::new();
        let mut ids = BTreeSet::new();
        let mut first_days = BTreeMap::new();
        for e in &self.events {
            let Some((root, xp)) = shares.get(&e.task_id) else {
                return Err("Unknown reward share".into());
            };
            if e.id.is_empty()
                || !ids.insert(&e.id)
                || *root != &e.root_id
                || *xp == 0
                || e.title.trim().is_empty()
                || e.title.encode_utf16().count() > 200
                || !valid_date(&e.day)
                || e.occurred_at.is_empty()
            {
                return Err("Invalid reward event".into());
            }
            let first = first_days.entry(&e.task_id).or_insert(&e.day);
            if *first != &e.day {
                return Err("Reward day changed".into());
            }
            if e.delta == *xp && active.insert(&e.task_id) {
                continue;
            }
            if e.delta == -*xp && active.remove(&e.task_id) {
                continue;
            }
            return Err("Duplicate or invalid reward event".into());
        }
        if tasks.iter().any(|t| !t.completed && active.contains(&t.id)) {
            return Err("Open task has active reward".into());
        }
        Ok(())
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Availability {
    start: String, end: String, daily_limit: i64, break_minutes: i64, rest_days: Vec<i64>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct Commitment { id: String, title: String, day: String, start: String, end: String, kind: String }
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct CalendarSession { id: String, task_id: String, day: String, start: i64, end: i64, locked: bool }
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct CalendarState { version: i64, availability: Availability, commitments: Vec<Commitment>, sessions: Vec<CalendarSession> }
impl CalendarState {
    fn validate(&self, tasks: &[Task]) -> Result<()> {
        let a = &self.availability;
        if self.version != 1 || !valid_time(&a.start) || !valid_time(&a.end) || a.start >= a.end || !(1..=1440).contains(&a.daily_limit) || !(0..=120).contains(&a.break_minutes) || a.rest_days.iter().any(|d| !(0..=6).contains(d)) || a.rest_days.iter().collect::<BTreeSet<_>>().len() != a.rest_days.len() {
            return Err("Invalid calendar availability".into());
        }
        let mut ids = BTreeSet::new();
        for c in &self.commitments {
            if c.id.is_empty() || !ids.insert(&c.id) || c.title.trim().is_empty() || c.title.encode_utf16().count()>200 || !valid_date(&c.day) || !valid_time(&c.start) || !valid_time(&c.end) || c.start>=c.end || !matches!(c.kind.as_str(),"fixed"|"protected") {
                return Err("Invalid calendar commitment".into());
            }
        }
        let mut sessions:Vec<_> = self.sessions.iter().collect();
        sessions.sort_by_key(|s|s.start);
        for (i,s) in sessions.iter().enumerate() {
            if s.id.is_empty() || !ids.insert(&s.id) || !tasks.iter().any(|t|t.id==s.task_id) || !valid_date(&s.day) || !(-144000000..=144000000).contains(&s.start) || !(-144000000..=144000000).contains(&s.end) || s.end<=s.start || s.end-s.start>1440 || (i>0 && sessions[i-1].end>s.start) {
                return Err("Invalid or overlapping calendar session".into());
            }
        }
        Ok(())
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NoteAttachment {
    id: String,
    name: String,
    mime: String,
    size: usize,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachmentPayload { id: String, data: String }
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    id: String,
    title: String,
    body: String,
    created_at: String,
    updated_at: String,
    targets: Vec<String>,
    pinned: bool,
    #[serde(default, skip_serializing_if="Vec::is_empty")]
    attachments: Vec<NoteAttachment>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    workspace: Workspace,
    today: BTreeMap<String, Point>,
    all: BTreeMap<String, Point>,
    links: Vec<[String; 2]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    hidden_links: Vec<[String; 2]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    dependencies: Vec<[String; 2]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    inbox: Vec<InboxEntry>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    recipes: Vec<Recipe>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    progression: Option<Progression>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    calendar: Option<CalendarState>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    notes: Vec<Note>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Stored {
    revision: i64,
    snapshot: Snapshot,
}

impl Snapshot {
    fn validate(&self) -> Result<()> {
        let w = &self.workspace;
        if w.version != 1 || !matches!(w.theme.as_str(), "light" | "dark") {
            return Err("Invalid workspace version or theme".into());
        }
        let mut ids = BTreeSet::new();
        for t in &w.tasks {
            if t.id.is_empty()
                || !ids.insert(&t.id)
                || t.title.trim().is_empty()
                || t.title.encode_utf16().count() > 200
                || t.created_at.is_empty()
                || t.minutes.is_some_and(|m| !(1..=1440).contains(&m))
                || t.difficulty.is_some_and(|d| !(1..=10).contains(&d))
                || t.xp_override
                    .is_some_and(|xp| !(0..=2160).contains(&xp) || t.parent_id.is_some())
            {
                return Err("Invalid or duplicate task".into());
            }
        }
        if let Some(p) = &self.progression {
            p.validate(&w.tasks)?;
        }
        if let Some(c) = &self.calendar { c.validate(&w.tasks)?; }
        let mut loaf_ids = BTreeSet::new();
        for l in &w.loaves {
            if l.id.is_empty()
                || !loaf_ids.insert(&l.id)
                || ids.contains(&l.id)
                || l.title.trim().is_empty()
                || l.title.encode_utf16().count() > 200
                || l.created_at.is_empty()
            {
                return Err("Invalid or duplicate Loaf".into());
            }
        }
        let mut note_ids = BTreeSet::new();
        let mut attachment_ids = BTreeSet::new();
        for n in &self.notes {
            if n.id.is_empty() || n.id.starts_with('@') || ids.contains(&n.id) || loaf_ids.contains(&n.id)
                || !note_ids.insert(&n.id) || n.title.trim().is_empty() || n.title.encode_utf16().count()>120
                || n.body.encode_utf16().count()>12000 || n.created_at.is_empty() || n.updated_at.is_empty()
                || n.targets.iter().collect::<BTreeSet<_>>().len()!=n.targets.len()
                || n.targets.iter().any(|id|!ids.contains(id)&&!loaf_ids.contains(id)) {
                return Err("Invalid note or linked case".into());
            }
            if n.attachments.len()>20 { return Err("Too many note attachments".into()); }
            for a in &n.attachments {
                if a.id.len()!=36 || !a.id.bytes().all(|b|b.is_ascii_hexdigit()||b==b'-') || !attachment_ids.insert(&a.id)
                  || a.name.trim().is_empty() || a.name.encode_utf16().count()>255 || a.name.chars().any(|c| c.is_control()||c=='/'||c=='\\')
                  || a.mime.len()>150 || a.size>20*1024*1024 { return Err("Invalid note attachment".into()); }
            }
        }
        for t in &w.tasks {
            if let Some(id) = &t.loaf_id {
                if !loaf_ids.contains(id) || t.parent_id.is_some() {
                    return Err("Invalid Loaf assignment".into());
                }
            }
            if let Some(id) = &t.parent_id {
                if id == &t.id || !w.tasks.iter().any(|p| &p.id == id && p.parent_id.is_none()) {
                    return Err("Invalid Crumb parent".into());
                }
            }
        }
        for t in &w.tasks {
            if let Some(repeat) = &t.repeat {
                if !matches!(repeat.as_str(), "daily" | "weekly")
                    || t.completed
                    || t.parent_id.is_some()
                    || w.tasks.iter().any(|c| c.parent_id.as_ref() == Some(&t.id))
                    || !t.due.as_deref().is_some_and(valid_date)
                {
                    return Err("Repeating slices must be open, dated and have no Crumbs.".into());
                }
            }
        }
        for t in &w.tasks {
            if let Some(time) = &t.due_time {
                if !t.due.as_deref().is_some_and(valid_date) || !valid_time(time) {
                    return Err("Invalid deadline time".into());
                }
            }
        }
        for positions in [&self.today, &self.all] {
            if positions
                .iter()
                .any(|(id, p)| id.is_empty() || !p.x.is_finite() || !p.y.is_finite())
            {
                return Err("Invalid placement".into());
            }
        }
        for edges in [&self.links, &self.hidden_links] {
            let mut pairs = BTreeSet::new();
            for [a, b] in edges {
                if a.is_empty() || a >= b || !pairs.insert((a, b)) {
                    return Err("Invalid or duplicate thread".into());
                }
            }
        }
        let mut recipe_ids = BTreeSet::new();
        for r in &self.recipes {
            if r.id.is_empty()
                || !recipe_ids.insert(&r.id)
                || r.title.trim().is_empty()
                || r.title.encode_utf16().count() > 200
                || r.steps.is_empty()
                || r.steps.len() > 100
            {
                return Err("Invalid recipe".into());
            }
            let mut prior = BTreeSet::new();
            let repeats: BTreeSet<_> = r
                .steps
                .iter()
                .filter(|s| s.repeat.is_some())
                .map(|s| &s.id)
                .collect();
            let mut expanded = 0;
            for step in &r.steps {
                let sessions = step.sessions.unwrap_or(1);
                if !(1..=30).contains(&sessions) || (step.repeat.is_some() && sessions != 1) {
                    return Err("Invalid recipe session count".into());
                }
                expanded += sessions;
                if expanded > 100
                    || (sessions > 1
                        && format!("{} (session {}/{})", step.title.trim(), sessions, sessions)
                            .encode_utf16()
                            .count()
                            > 200)
                {
                    return Err("Invalid expanded recipe".into());
                }
                if step.id.is_empty()
                    || prior.contains(&step.id)
                    || step.title.trim().is_empty()
                    || step.title.encode_utf16().count() > 200
                    || !(1..=1440).contains(&step.minutes)
                    || step
                        .after
                        .as_ref()
                        .is_some_and(|a| !prior.contains(a) || repeats.contains(a))
                    || step.repeat.as_ref().is_some_and(|r| {
                        !matches!(r.as_str(), "daily" | "weekly") || step.after.is_some()
                    })
                {
                    return Err("Invalid recipe step".into());
                }
                prior.insert(&step.id);
            }
        }
        let mut inbox_ids = BTreeSet::new();
        for e in &self.inbox {
            if e.id.is_empty()
                || !inbox_ids.insert(&e.id)
                || e.raw.trim().is_empty()
                || e.raw.encode_utf16().count() > 30000
                || e.reason.is_empty()
                || e.reason.encode_utf16().count() > 250
                || e.created_at.is_empty()
            {
                return Err("Invalid Inbox entry".into());
            }
        }
        let mut seen = BTreeSet::new();
        let mut degrees: BTreeMap<&str, usize> =
            w.tasks.iter().map(|t| (t.id.as_str(), 0)).collect();
        let mut outgoing: BTreeMap<&str, Vec<&str>> =
            w.tasks.iter().map(|t| (t.id.as_str(), vec![])).collect();
        for [a, b] in &self.dependencies {
            if a == b || !ids.contains(a) || !ids.contains(b) || !seen.insert((a, b)) {
                return Err("Invalid or duplicate dependency".into());
            }
            let pre = w.tasks.iter().find(|t| t.id == *a).unwrap();
            let dep = w.tasks.iter().find(|t| t.id == *b).unwrap();
            if dep.completed && !pre.completed {
                return Err("A completed task cannot depend on an open task".into());
            }
            *degrees.get_mut(b.as_str()).unwrap() += 1;
            outgoing.get_mut(a.as_str()).unwrap().push(b.as_str());
        }
        let mut queue: Vec<&str> = degrees
            .iter()
            .filter_map(|(&k, &d)| if d == 0 { Some(k) } else { None })
            .collect();
        let mut i = 0;
        while i < queue.len() {
            for b in &outgoing[queue[i]] {
                let d = degrees.get_mut(b).unwrap();
                *d -= 1;
                if *d == 0 {
                    queue.push(b);
                }
            }
            i += 1;
        }
        if queue.len() != w.tasks.len() {
            return Err("Dependency cycle".into());
        }
        Ok(())
    }
}
pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path).map_err(err)?;
    conn.busy_timeout(Duration::from_secs(5)).map_err(err)?;
    if conn.is_readonly("main").map_err(err)? {
        return Err(
            "Database is read-only; launch Loaf from your regular Windows terminal.".into(),
        );
    }
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let version: i64 = tx
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(err)?;
    match version {
        0 => {
            tx.execute_batch("
                CREATE TABLE workspace (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=1), theme TEXT NOT NULL CHECK(theme IN ('light','dark')), pinned INTEGER NOT NULL CHECK(pinned IN (0,1)));
                CREATE TABLE task (id TEXT PRIMARY KEY NOT NULL, ordering INTEGER NOT NULL UNIQUE, title TEXT NOT NULL, created_at TEXT NOT NULL, due TEXT, minutes INTEGER CHECK(minutes BETWEEN 1 AND 1440), completed INTEGER NOT NULL CHECK(completed IN (0,1)));
                CREATE TABLE placement (scope TEXT NOT NULL CHECK(scope IN ('today','all')), task_id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, absolute INTEGER NOT NULL DEFAULT 0 CHECK(absolute IN (0,1)), PRIMARY KEY(scope,task_id));
                CREATE TABLE visual_link (a TEXT NOT NULL, b TEXT NOT NULL, CHECK(a<b), PRIMARY KEY(a,b));
                CREATE TABLE legacy_backup (id INTEGER PRIMARY KEY CHECK(id=1), raw_json TEXT NOT NULL);
                PRAGMA user_version=2;").map_err(err)?;
        }
        1 => {
            tx.execute_batch("ALTER TABLE placement ADD COLUMN absolute INTEGER NOT NULL DEFAULT 0 CHECK(absolute IN (0,1)); PRAGMA user_version=2;").map_err(err)?;
        }
        2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 => {}
        _ => return Err("Unsupported database schema; existing data has not been changed".into()),
    }
    if version < 3 {
        tx.execute_batch("CREATE TABLE hidden_link (a TEXT NOT NULL,b TEXT NOT NULL,CHECK(a<b),PRIMARY KEY(a,b));
        CREATE TABLE loaf (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL);
        ALTER TABLE task ADD COLUMN loaf_id TEXT;
        ALTER TABLE task ADD COLUMN parent_id TEXT;
        PRAGMA user_version=3;").map_err(err)?;
    }
    if version < 4 {
        tx.execute_batch("CREATE TABLE dependency (prerequisite TEXT NOT NULL, dependent TEXT NOT NULL, CHECK(prerequisite<>dependent), PRIMARY KEY(prerequisite,dependent)); PRAGMA user_version=4;").map_err(err)?;
    }
    if version < 5 {
        tx.execute_batch("ALTER TABLE task ADD COLUMN repeat TEXT CHECK(repeat IN ('daily','weekly')); PRAGMA user_version=5;").map_err(err)?;
    }
    if version < 6 {
        tx.execute_batch("CREATE TABLE inbox_entry (id TEXT PRIMARY KEY NOT NULL, ordering INTEGER NOT NULL UNIQUE, raw TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL); PRAGMA user_version=6;").map_err(err)?;
    }
    if version < 7 {
        tx.execute_batch("ALTER TABLE task ADD COLUMN due_time TEXT; CREATE TABLE recipe (id TEXT PRIMARY KEY NOT NULL, ordering INTEGER NOT NULL UNIQUE, data TEXT NOT NULL); PRAGMA user_version=7;").map_err(err)?;
    }
    if version < 8 {
        tx.execute_batch("PRAGMA user_version=8;").map_err(err)?;
    }
    if version < 9 {
        tx.execute_batch("ALTER TABLE task ADD COLUMN difficulty INTEGER CHECK(difficulty BETWEEN 1 AND 10); ALTER TABLE task ADD COLUMN xp_override INTEGER CHECK(xp_override BETWEEN 0 AND 2160); CREATE TABLE progression (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL); PRAGMA user_version=9;").map_err(err)?;
    }
    if version < 10 { tx.execute_batch("CREATE TABLE calendar (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL); PRAGMA user_version=10;").map_err(err)?; }
    if version < 11 { tx.execute_batch("ALTER TABLE loaf ADD COLUMN keep_on_board INTEGER CHECK(keep_on_board IN (0,1)); PRAGMA user_version=11;").map_err(err)?; }
    if version < 12 { tx.execute_batch("CREATE TABLE note (id TEXT PRIMARY KEY NOT NULL, ordering INTEGER NOT NULL UNIQUE, data TEXT NOT NULL); PRAGMA user_version=12;").map_err(err)?; }
    if version < 13 { tx.execute_batch("CREATE TABLE note_attachment (id TEXT PRIMARY KEY NOT NULL, note_id TEXT NOT NULL, data TEXT NOT NULL); PRAGMA user_version=13;").map_err(err)?; }
    tx.commit().map_err(err)?;
    Ok(conn)
}
pub fn read_existing(path: &Path) -> Result<Option<Stored>> {
    let mut c = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(err)?;
    c.busy_timeout(Duration::from_secs(5)).map_err(err)?;
    load(&mut c)
}
fn read(conn: &Connection) -> Result<Option<Stored>> {
    let version: i64 = conn
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(err)?;
    if !(1..=13).contains(&version) {
        return Err("Unsupported database schema".into());
    }

    let meta = conn
        .query_row(
            "SELECT revision,theme,pinned FROM workspace WHERE id=1",
            [],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, bool>(2)?,
                ))
            },
        )
        .optional()
        .map_err(err)?;
    let Some((revision, theme, pinned)) = meta else {
        return Ok(None);
    };
    let mut q = conn
        .prepare(if version>=9 {"SELECT id,title,created_at,due,minutes,completed,loaf_id,parent_id,repeat,due_time,difficulty,xp_override FROM task ORDER BY ordering"} else if version>=7 {"SELECT id,title,created_at,due,minutes,completed,loaf_id,parent_id,repeat,due_time,NULL,NULL FROM task ORDER BY ordering"} else if version>=5 {"SELECT id,title,created_at,due,minutes,completed,loaf_id,parent_id,repeat,NULL,NULL,NULL FROM task ORDER BY ordering"} else if version>=3 {"SELECT id,title,created_at,due,minutes,completed,loaf_id,parent_id,NULL,NULL,NULL,NULL FROM task ORDER BY ordering"} else {"SELECT id,title,created_at,due,minutes,completed,NULL,NULL,NULL,NULL,NULL,NULL FROM task ORDER BY ordering"})
        .map_err(err)?;
    let tasks = q
        .query_map([], |r| {
            Ok(Task {
                id: r.get(0)?,
                title: r.get(1)?,
                created_at: r.get(2)?,
                due: r.get(3)?,
                minutes: r.get(4)?,
                completed: r.get(5)?,
                loaf_id: r.get(6)?,
                parent_id: r.get(7)?,
                repeat: r.get(8)?,
                due_time: r.get(9)?,
                difficulty: r.get(10)?,
                xp_override: r.get(11)?,
            })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    let placements = |scope: &str| -> Result<BTreeMap<String, Point>> {
        let mut q = conn
            .prepare(if version >= 2 {
                "SELECT task_id,x,y,absolute FROM placement WHERE scope=?1"
            } else {
                "SELECT task_id,x,y,0 FROM placement WHERE scope=?1"
            })
            .map_err(err)?;
        let rows = q
            .query_map([scope], |r| {
                Ok((
                    r.get(0)?,
                    Point {
                        x: r.get(1)?,
                        y: r.get(2)?,
                        absolute: r.get(3)?,
                    },
                ))
            })
            .map_err(err)?;
        rows.collect::<rusqlite::Result<BTreeMap<_, _>>>()
            .map_err(err)
    };
    let mut q = conn
        .prepare("SELECT a,b FROM visual_link ORDER BY a,b")
        .map_err(err)?;
    let links = q
        .query_map([], |r| Ok([r.get(0)?, r.get(1)?]))
        .map_err(err)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(err)?;
    let (loaves, hidden_links) = if version >= 3 {
        let mut q = conn
            .prepare(if version>=11 {"SELECT id,title,created_at,keep_on_board FROM loaf ORDER BY created_at,id"} else {"SELECT id,title,created_at,NULL FROM loaf ORDER BY created_at,id"})
            .map_err(err)?;
        let loaves = q
            .query_map([], |r| {
                Ok(Loaf {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    created_at: r.get(2)?,
                    keep_on_board: r.get(3)?,
                })
            })
            .map_err(err)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(err)?;
        let mut q = conn
            .prepare("SELECT a,b FROM hidden_link ORDER BY a,b")
            .map_err(err)?;
        let hidden = q
            .query_map([], |r| Ok([r.get(0)?, r.get(1)?]))
            .map_err(err)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(err)?;
        (loaves, hidden)
    } else {
        (vec![], vec![])
    };
    let dependencies = if version >= 4 {
        let mut q = conn
            .prepare(
                "SELECT prerequisite,dependent FROM dependency ORDER BY prerequisite,dependent",
            )
            .map_err(err)?;
        let rows = q
            .query_map([], |r| Ok([r.get(0)?, r.get(1)?]))
            .map_err(err)?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?
    } else {
        vec![]
    };
    let inbox = if version >= 6 {
        let mut q = conn
            .prepare("SELECT id,raw,reason,created_at FROM inbox_entry ORDER BY ordering")
            .map_err(err)?;
        let rows = q
            .query_map([], |r| {
                Ok(InboxEntry {
                    id: r.get(0)?,
                    raw: r.get(1)?,
                    reason: r.get(2)?,
                    created_at: r.get(3)?,
                })
            })
            .map_err(err)?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?
    } else {
        vec![]
    };
    let recipes = if version >= 7 {
        let mut q = conn
            .prepare("SELECT data FROM recipe ORDER BY ordering")
            .map_err(err)?;
        let rows = q.query_map([], |r| r.get::<_, String>(0)).map_err(err)?;
        let mut result = vec![];
        for row in rows {
            result.push(serde_json::from_str::<Recipe>(&row.map_err(err)?).map_err(err)?);
        }
        result
    } else {
        vec![]
    };
    let progression = if version >= 9 {
        read_progression(conn)?
    } else {
        None
    };
    let calendar = if version >= 10 { let raw:Option<String> = conn.query_row("SELECT data FROM calendar WHERE id=1",[],|r|r.get(0)).optional().map_err(err)?; raw.map(|x|serde_json::from_str(&x).map_err(err)).transpose()? } else { None };
    let notes = if version >= 12 {
        let mut q=conn.prepare("SELECT data FROM note ORDER BY ordering").map_err(err)?;
        let rows=q.query_map([],|r|r.get::<_,String>(0)).map_err(err)?;
        let mut result=vec![];
        for row in rows {result.push(serde_json::from_str::<Note>(&row.map_err(err)?).map_err(err)?);}
        result
    } else {vec![]};
    let snapshot = Snapshot {
        workspace: Workspace {
            version: 1,
            tasks,
            theme,
            pinned,
            loaves,
        },
        today: placements("today")?,
        all: placements("all")?,
        links,
        hidden_links,
        dependencies,
        inbox,
        recipes,
        progression,
        calendar,
        notes,
    };
    snapshot.validate()?;
    if version>=13 {
        let expected:BTreeMap<_,_>=snapshot.notes.iter().flat_map(|n|n.attachments.iter().map(move |a|(a.id.clone(),(n.id.clone(),a.size.div_ceil(3)*4)))).collect();
        if attachment_index(conn)?!=expected {return Err("Attachment metadata and contents do not match".into());}
    }
    Ok(Some(Stored { revision, snapshot }))
}
pub fn load(conn: &mut Connection) -> Result<Option<Stored>> {
    let tx = conn.transaction().map_err(err)?;
    let result = read(&tx)?;
    tx.commit().map_err(err)?;
    Ok(result)
}
fn read_progression(conn: &Connection) -> Result<Option<Progression>> {
    let raw: Option<String> = conn
        .query_row("SELECT data FROM progression WHERE id=1", [], |r| r.get(0))
        .optional()
        .map_err(err)?;
    raw.map(|value| serde_json::from_str(&value).map_err(err))
        .transpose()
}
fn attachment_index(conn:&Connection)->Result<BTreeMap<String,(String,usize)>> {
    let mut stmt=conn.prepare("SELECT id,note_id,length(data) FROM note_attachment").map_err(err)?;
    let rows=stmt.query_map([],|r|Ok((r.get::<_,String>(0)?,(r.get::<_,String>(1)?,r.get::<_,u32>(2)? as usize)))).map_err(err)?;
    rows.collect::<std::result::Result<BTreeMap<_,_>,_>>().map_err(err)
}
fn valid_attachment_data(a:&NoteAttachment,data:&str)->bool {
    let pad=(3-a.size%3)%3;
    data.len()==a.size.div_ceil(3)*4 && data.len()>=pad &&
    data.as_bytes()[..data.len()-pad].iter().all(|b|b.is_ascii_alphanumeric()||*b==b'+'||*b==b'/') &&
    data.as_bytes()[data.len()-pad..].iter().all(|b|*b==b'=')
}
fn sync_attachments(tx:&Transaction,s:&Snapshot,payloads:&[AttachmentPayload])->Result<()> {
    s.validate()?;
    let mut old=attachment_index(tx)?;
    let mut pending=BTreeMap::new();
    for a in payloads {if pending.insert(a.id.as_str(),a.data.as_str()).is_some(){return Err("Duplicate attachment payload".into());}}
    for n in &s.notes { for a in &n.attachments {
        if let Some((owner,length))=old.remove(&a.id) {
            if owner!=n.id || length!=a.size.div_ceil(3)*4 || pending.contains_key(a.id.as_str()) {return Err("Existing attachment cannot be replaced".into());}
        } else {
            let data=pending.remove(a.id.as_str()).ok_or("Missing attachment contents")?;
            if !valid_attachment_data(a,data) {return Err("Invalid attachment contents".into());}
            tx.execute("INSERT INTO note_attachment VALUES (?1,?2,?3)",rusqlite::params![a.id,n.id,data]).map_err(err)?;
        }
    }}
    if !pending.is_empty(){return Err("Unreferenced attachment".into());}
    for id in old.keys(){tx.execute("DELETE FROM note_attachment WHERE id=?1",[id]).map_err(err)?;}
    Ok(())
}
pub fn read_attachment(conn:&Connection,id:&str)->Result<String>{
    conn.query_row("SELECT data FROM note_attachment WHERE id=?1",[id],|r|r.get(0)).map_err(err)
}
fn replace(tx: &Transaction, revision: i64, s: &Snapshot) -> Result<()> {
    s.validate()?;
    tx.execute("DELETE FROM note",[]).map_err(err)?;
    for (i,n) in s.notes.iter().enumerate(){
        tx.execute("INSERT INTO note VALUES(?1,?2,?3)",params![n.id,i as i64,serde_json::to_string(n).map_err(err)?]).map_err(err)?;
    }
    if let Some(c) = &s.calendar { tx.execute("INSERT INTO calendar VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",[serde_json::to_string(c).map_err(err)?]).map_err(err)?; } else { tx.execute("DELETE FROM calendar",[]).map_err(err)?; }
    if let Some(old) = read_progression(tx)? {
        let next = s.progression.as_ref().ok_or("Cannot discard XP history")?;
        if !next.pools.starts_with(&old.pools) || !next.events.starts_with(&old.events) {
            return Err("XP history is append-only".into());
        }
    }
    if let Some(p) = &s.progression {
        tx.execute(
            "INSERT INTO progression VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
            [serde_json::to_string(p).map_err(err)?],
        )
        .map_err(err)?;
    }
    tx.execute("INSERT INTO workspace VALUES(1,?1,?2,?3) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,theme=excluded.theme,pinned=excluded.pinned",params![revision,s.workspace.theme,s.workspace.pinned]).map_err(err)?;
    tx.execute_batch("DELETE FROM recipe; DELETE FROM inbox_entry; DELETE FROM dependency; DELETE FROM task; DELETE FROM placement; DELETE FROM visual_link; DELETE FROM hidden_link; DELETE FROM loaf;")
        .map_err(err)?;
    for l in &s.workspace.loaves {
        tx.execute(
            "INSERT INTO loaf VALUES(?1,?2,?3,?4)",
            params![l.id, l.title, l.created_at,l.keep_on_board],
        )
        .map_err(err)?;
    }
    for (ordinal, t) in s.workspace.tasks.iter().enumerate() {
        tx.execute(
            "INSERT INTO task VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
            params![
                t.id,
                ordinal as i64,
                t.title,
                t.created_at,
                t.due,
                t.minutes,
                t.completed,
                t.loaf_id,
                t.parent_id,
                t.repeat,
                t.due_time,
                t.difficulty,
                t.xp_override
            ],
        )
        .map_err(err)?;
    }
    for (scope, positions) in [("today", &s.today), ("all", &s.all)] {
        for (id, p) in positions {
            tx.execute(
                "INSERT INTO placement VALUES(?1,?2,?3,?4,?5)",
                params![scope, id, p.x, p.y, p.absolute],
            )
            .map_err(err)?;
        }
    }
    for [a, b] in &s.links {
        tx.execute("INSERT INTO visual_link VALUES(?1,?2)", params![a, b])
            .map_err(err)?;
    }
    for [a, b] in &s.hidden_links {
        tx.execute("INSERT INTO hidden_link VALUES(?1,?2)", params![a, b])
            .map_err(err)?;
    }
    for [a, b] in &s.dependencies {
        tx.execute("INSERT INTO dependency VALUES(?1,?2)", params![a, b])
            .map_err(err)?;
    }
    for (i, e) in s.inbox.iter().enumerate() {
        tx.execute(
            "INSERT INTO inbox_entry VALUES(?1,?2,?3,?4,?5)",
            params![e.id, i as i64, e.raw, e.reason, e.created_at],
        )
        .map_err(err)?;
    }
    for (i, r) in s.recipes.iter().enumerate() {
        tx.execute(
            "INSERT INTO recipe VALUES(?1,?2,?3)",
            params![r.id, i as i64, serde_json::to_string(r).map_err(err)?],
        )
        .map_err(err)?;
    }
    Ok(())
}
pub fn initialize(conn: &mut Connection, snapshot: Snapshot, legacy: String) -> Result<Stored> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    if let Some(existing) = read(&tx)? {
        tx.commit().map_err(err)?;
        return Ok(existing);
    }
    serde_json::from_str::<serde_json::Value>(&legacy).map_err(err)?;
    sync_attachments(&tx,&snapshot,&[])?;
    replace(&tx, 1, &snapshot)?;
    tx.execute("INSERT INTO legacy_backup VALUES(1,?1)", [legacy])
        .map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(Stored {
        revision: 1,
        snapshot,
    })
}
#[cfg(test)]
pub fn save(conn: &mut Connection, expected: i64, snapshot: &Snapshot) -> Result<i64> {
    save_with_attachments(conn,expected,snapshot,&[])
}
pub fn save_with_attachments(conn: &mut Connection, expected: i64, snapshot: &Snapshot,payloads:&[AttachmentPayload]) -> Result<i64> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let actual: i64 = tx
        .query_row("SELECT revision FROM workspace WHERE id=1", [], |r| {
            r.get(0)
        })
        .map_err(err)?;
    if actual != expected {
        return Err("Workspace changed in another window. Reopen Loaf before saving.".into());
    }
    let revision = actual.checked_add(1).ok_or("Revision overflow")?;
    sync_attachments(&tx,snapshot,payloads)?;
    replace(&tx, revision, snapshot)?;
    tx.commit().map_err(err)?;
    Ok(revision)
}
// Create a standalone SQLite recovery image from a consistent database snapshot,
// not a raw copy of the live file (which may have a pending journal).
pub fn recovery_copy(conn: &mut Connection, target: &Path) -> Result<Stored> {
    let original = load(conn)?.ok_or("Workspace not initialized")?;
    if target.exists() { return Err("Recovery image already exists".into()); }
    let filename = target.to_str().ok_or("Invalid recovery image path")?;
    conn.execute("VACUUM INTO ?1", [filename]).map_err(err)?;
    let mut image = Connection::open_with_flags(target, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
    let check: String = image.pragma_query_value(None, "quick_check", |r| r.get(0)).map_err(err)?;
    if check != "ok" { return Err("Recovery image failed SQLite integrity check".into()); }
    let copy = load(&mut image)?.ok_or("Recovery image is empty")?;
    if serde_json::to_value(&original).map_err(err)? != serde_json::to_value(&copy).map_err(err)? {
        return Err("Workspace changed while making recovery image; retry after saving".into());
    }
    Ok(copy)
}
pub fn export(conn: &mut Connection) -> Result<serde_json::Value> {
    let tx = conn.transaction().map_err(err)?;
    let data = read(&tx)?.ok_or("Workspace not initialized")?;
    let backup: String = tx
        .query_row("SELECT raw_json FROM legacy_backup WHERE id=1", [], |r| {
            r.get(0)
        })
        .map_err(err)?;
    let mut attachments=BTreeMap::new();
    for id in attachment_index(&tx)?.keys(){attachments.insert(id.clone(),read_attachment(&tx,id)?);}
    Ok(
        serde_json::json!({"attachmentData":attachments,"format":"loaf-export-v1","data":data,"legacyBackup":serde_json::from_str::<serde_json::Value>(&backup).map_err(err)?}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn attachments_roundtrip_and_delete_atomically() {
        let mut conn=open(Path::new(":memory:")).unwrap();
        let mut s=fixture();
        initialize(&mut conn,s.clone(),"{}".into()).unwrap();
        let id="00000000-0000-0000-0000-000000000001".to_string();
        s.notes.push(Note{id:"note".into(),title:"Evidence".into(),body:"".into(),created_at:"now".into(),updated_at:"now".into(),targets:vec![],pinned:false,
            attachments:vec![NoteAttachment{id:id.clone(),name:"evidence.pdf".into(),mime:"application/pdf".into(),size:3}]});
        assert!(save(&mut conn,1,&s).is_err());
        assert_eq!(save_with_attachments(&mut conn,1,&s,&[AttachmentPayload{id:id.clone(),data:"YWJj".into()}]).unwrap(),2);
        assert_eq!(save(&mut conn,2,&s).unwrap(),3);
        assert_eq!(read_attachment(&conn,&id).unwrap(),"YWJj");
        assert_eq!(export(&mut conn).unwrap()["attachmentData"][&id],"YWJj");
        s.notes.clear();save(&mut conn,3,&s).unwrap();
        assert!(read_attachment(&conn,&id).is_err());
    }
    #[test]
    fn recovery_image_preserves_committed_workspace_and_rejects_overwrite() {
        let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let dir=std::env::temp_dir();
        let live=dir.join(format!("loaf-live-{stamp}.sqlite3"));
        let image=dir.join(format!("loaf-recovery-{stamp}.sqlite3"));
        let mut conn=open(&live).unwrap();
        initialize(&mut conn,fixture(),"{}".into()).unwrap();
        let original=load(&mut conn).unwrap().unwrap();
        let backup=recovery_copy(&mut conn,&image).unwrap();
        assert_eq!(serde_json::to_value(&backup).unwrap(),serde_json::to_value(&original).unwrap());
        assert!(recovery_copy(&mut conn,&image).is_err());
        let mut newer=fixture();newer.workspace.tasks[0].title="Newer".into();
        save(&mut conn,original.revision,&newer).unwrap();
        let reopened=read_existing(&image).unwrap().unwrap();
        assert_eq!(serde_json::to_value(reopened).unwrap(),serde_json::to_value(original).unwrap());
        assert_eq!(load(&mut conn).unwrap().unwrap().snapshot.workspace.tasks[0].title,"Newer");
        drop(conn);std::fs::remove_file(live).unwrap();std::fs::remove_file(image).unwrap();
    }
    fn fixture() -> Snapshot {
        serde_json::from_value(serde_json::json!({
        "workspace":{"version":1,"theme":"dark","pinned":false,"tasks":[{"id":"a","title":"Review","createdAt":"2026-12-22T00:00:00Z","due":null,"minutes":45,"completed":true},{"id":"b","title":"Practice","createdAt":"2026-12-22T00:00:00Z","due":null,"minutes":null,"completed":false}]},
        "today":{"a":{"x":24,"y":-12}},"all":{"b":{"x":0,"y":48}},"links":[["a","b"]]
    })).unwrap()
    }
    #[test]
    fn migration_restart_and_rollback() {
        let path = std::env::temp_dir().join(format!(
            "loaf-test-{}-{}.sqlite3",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let mut c = open(&path).unwrap();
        assert!(load(&mut c).unwrap().is_none());
        let original = fixture();
        let raw = "{\"original\":true}".to_string();
        assert_eq!(
            initialize(&mut c, original.clone(), raw.clone())
                .unwrap()
                .revision,
            1
        );
        drop(c);
        let mut c = open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot, original);
        let mut changed = original.clone();
        changed.workspace.tasks[0].completed = false;
        assert_eq!(save(&mut c, 1, &changed).unwrap(), 2);
        assert!(save(&mut c, 1, &original).is_err());
        let mut invalid = changed.clone();
        invalid
            .workspace
            .tasks
            .push(invalid.workspace.tasks[0].clone());
        assert!(save(&mut c, 2, &invalid).is_err());
        // A failing SQL statement after deletion must roll back all tables.
        c.execute_batch("CREATE TRIGGER test_fail BEFORE INSERT ON task WHEN NEW.id='b' BEGIN SELECT RAISE(ABORT,'forced failure'); END;").unwrap();
        assert!(save(&mut c, 2, &original).is_err());
        assert_eq!(
            load(&mut c).unwrap().unwrap(),
            Stored {
                revision: 2,
                snapshot: changed.clone()
            }
        );
        assert_eq!(
            initialize(&mut c, original, "{}".into()).unwrap().snapshot,
            changed
        );
        assert_eq!(export(&mut c).unwrap()["legacyBackup"]["original"], true);
        drop(c);
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn version_one_upgrade_preserves_relative_and_persists_absolute_positions() {
        let path = std::env::temp_dir().join(format!(
            "loaf-placement-{}-{}.sqlite3",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let mut c = open(&path).unwrap();
        let original = fixture();
        initialize(&mut c, original.clone(), "{}".into()).unwrap();
        // Recreate the v1 table shape and schema marker, leaving the existing records intact.
        c.execute_batch("ALTER TABLE placement DROP COLUMN absolute; ALTER TABLE task DROP COLUMN loaf_id; ALTER TABLE task DROP COLUMN parent_id; ALTER TABLE task DROP COLUMN repeat; ALTER TABLE task DROP COLUMN due_time; ALTER TABLE task DROP COLUMN difficulty; ALTER TABLE task DROP COLUMN xp_override; DROP TABLE note_attachment; DROP TABLE note; DROP TABLE calendar; DROP TABLE progression; DROP TABLE loaf; DROP TABLE hidden_link; DROP TABLE dependency; DROP TABLE inbox_entry; DROP TABLE recipe; PRAGMA user_version=1;")
            .unwrap();
        drop(c);
        assert_eq!(read_existing(&path).unwrap().unwrap().snapshot, original);
        let mut c = open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot, original);
        let mut changed = original.clone();
        changed.workspace.loaves.push(Loaf {
            id: "loaf".into(),
            title: "Finals".into(),
            created_at: "2026-12-22".into(),
            keep_on_board: Some(true),
        });
        changed.workspace.tasks[0].loaf_id = Some("loaf".into());
        changed.workspace.tasks[1].parent_id = Some("a".into());
        changed.hidden_links.push(["a".into(), "b".into()]);
        changed.dependencies.push(["a".into(), "b".into()]);
        changed.inbox.push(InboxEntry {
            id: "capture".into(),
            raw: "Review @nextweek".into(),
            reason: "Unknown date".into(),
            created_at: "2026-12-22".into(),
        });
        let mut repeating = changed.workspace.tasks[1].clone();
        repeating.id = "recurring".into();
        repeating.parent_id = None;
        repeating.due = Some("2026-12-23".into());
        repeating.repeat = Some("weekly".into());
        repeating.due_time = Some("18:30".into());
        changed.recipes.push(Recipe {
            id: "r".into(),
            title: "Example".into(),
            steps: vec![RecipeStep {
                id: "s".into(),
                title: "Review".into(),
                minutes: 30,
                sessions: Some(3),
                after: None,
                repeat: None,
            }],
        });
        changed.workspace.tasks.push(repeating);
        changed.all.insert(
            "loaf".into(),
            Point {
                x: -150.0,
                y: 300.0,
                absolute: true,
            },
        );

        changed.today.insert(
            "a".into(),
            Point {
                x: -1500.0,
                y: 4500.0,
                absolute: true,
            },
        );
        assert_eq!(save(&mut c, 1, &changed).unwrap(), 2);
        drop(c);
        let mut c = open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot, changed);
        let mut invalid = changed.clone();
        invalid.workspace.tasks[0].parent_id = Some("b".into());
        assert!(save(&mut c, 2, &invalid).is_err());
        let mut cycle = changed.clone();
        cycle.workspace.tasks[0].completed = false;
        cycle.dependencies.push(["b".into(), "a".into()]);
        assert!(save(&mut c, 2, &cycle).is_err());
        assert_eq!(
            export(&mut c).unwrap()["data"]["snapshot"]["dependencies"][0][1],
            "b"
        );
        assert_eq!(
            export(&mut c).unwrap()["data"]["snapshot"]["hiddenLinks"][0][0],
            "a"
        );
        assert_eq!(
            export(&mut c).unwrap()["data"]["snapshot"]["today"]["a"]["absolute"],
            true
        );
        drop(c);
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn progression_roundtrip_and_append_only() {
        let mut c = open(
            &std::env::temp_dir().join(format!(
                "loaf-xp-{}-{}.sqlite",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            )),
        )
        .unwrap();
        let original = fixture();
        let stored = initialize(&mut c, original.clone(), "{}".into()).unwrap();
        let mut next = original.clone();
        next.workspace.tasks[1].completed = true;
        next.workspace.tasks[1].difficulty = Some(5);
        next.workspace.tasks[1].xp_override = Some(30);
        next.progression=Some(serde_json::from_value(serde_json::json!({
         "version":1,"pools":[{"rootId":"b","budget":30,"shares":[{"taskId":"b","xp":30}]}],
         "events":[{"id":"e1","taskId":"b","rootId":"b","title":"Practice","day":"2026-12-22","occurredAt":"2026-12-22T00:00:00Z","delta":30}]
        })).unwrap());
        let revision = save(&mut c, stored.revision, &next).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot, next);
        assert_eq!(
            export(&mut c).unwrap()["data"]["snapshot"]["progression"]["events"][0]["delta"],
            30
        );
        let mut invalid = next.clone();
        invalid.progression = None;
        assert!(save(&mut c, revision, &invalid).is_err());
        invalid = next.clone();
        invalid.workspace.tasks[1].completed = false;
        assert!(save(&mut c, revision, &invalid).is_err());
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot, next);
    }
    #[test]
    fn calendar_v9_upgrade_restart_and_rollback() {
        let path = std::env::temp_dir().join(format!("loaf-calendar-{}-{}.sqlite3",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut c=open(&path).unwrap();
        let original=fixture();
        initialize(&mut c,original.clone(),"{}".into()).unwrap();
        c.execute_batch("DROP TABLE note_attachment; DROP TABLE note; DROP TABLE calendar; ALTER TABLE loaf DROP COLUMN keep_on_board; PRAGMA user_version=9;").unwrap();
        drop(c);
        let mut c=open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,original);
        let mut next=original.clone();
        next.calendar=Some(serde_json::from_value(serde_json::json!({
          "version":1,"availability":{"start":"09:00","end":"17:00","dailyLimit":120,"breakMinutes":10,"restDays":[0]},
          "commitments":[{"id":"appointment","title":"Class","day":"2026-12-22","start":"10:00","end":"11:00","kind":"fixed"}],
          "sessions":[{"id":"session","taskId":"b","day":"2026-12-22","start":29966940,"end":29966965,"locked":true}]
        })).unwrap());
        assert_eq!(save(&mut c,1,&next).unwrap(),2);
        drop(c);
        let mut c=open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,next);
        assert_eq!(export(&mut c).unwrap()["data"]["snapshot"]["calendar"]["sessions"][0]["locked"],true);
        let mut invalid=next.clone();
        let mut duplicate=invalid.calendar.as_ref().unwrap().sessions[0].clone();
        duplicate.id="collision".into();
        invalid.calendar.as_mut().unwrap().sessions.push(duplicate);
        assert!(save(&mut c,2,&invalid).is_err());
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,next);
        drop(c);
        let _=std::fs::remove_file(path);
    }

    #[test]
    fn archive_preference_v10_roundtrip() {
        let path=std::env::temp_dir().join(format!("loaf-archive-{}-{}.sqlite3",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut c=open(&path).unwrap();
        let mut original=fixture();
        original.workspace.loaves.push(Loaf{id:"archive".into(),title:"Closed case".into(),created_at:"2026-12-22".into(),keep_on_board:None});
        initialize(&mut c,original.clone(),"{}".into()).unwrap();
        c.execute_batch("DROP TABLE note_attachment; DROP TABLE note; ALTER TABLE loaf DROP COLUMN keep_on_board; PRAGMA user_version=10;").unwrap();
        drop(c);
        let mut c=open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,original);
        original.workspace.loaves[0].keep_on_board=Some(true);
        save(&mut c,1,&original).unwrap();
        drop(c);
        let mut c=open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,original);
        assert_eq!(export(&mut c).unwrap()["data"]["snapshot"]["workspace"]["loaves"][0]["keepOnBoard"],true);
        drop(c);
        let _=std::fs::remove_file(path);
    }
    #[test]
    fn notes_v11_migration_restart_export_and_invalid_target(){
        let path=std::env::temp_dir().join(format!("loaf-notes-{}-{}.sqlite3",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let mut c=open(&path).unwrap();
        let original=fixture();
        initialize(&mut c,original.clone(),"{}".into()).unwrap();
        c.execute_batch("DROP TABLE note_attachment; DROP TABLE note; PRAGMA user_version=11;").unwrap();
        drop(c);
        let mut c=open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,original);
        let mut changed=original.clone();
        changed.notes.push(Note{id:"n".into(),title:"Case note".into(),body:"**Evidence**".into(),created_at:"2026-12-22".into(),updated_at:"2026-12-22".into(),targets:vec!["a".into()],pinned:true,attachments:vec![]});
        save(&mut c,1,&changed).unwrap();drop(c);
        let mut c=open(&path).unwrap();
        assert_eq!(load(&mut c).unwrap().unwrap().snapshot,changed);
        assert_eq!(export(&mut c).unwrap()["data"]["snapshot"]["notes"][0]["body"],"**Evidence**");
        let mut invalid=changed.clone();invalid.notes[0].targets.push("missing".into());
        assert!(save(&mut c,2,&invalid).is_err());assert_eq!(load(&mut c).unwrap().unwrap().snapshot,changed);
        drop(c);let _=std::fs::remove_file(path);
    }
    #[test]
    fn unknown_schema_is_not_replaced() {
        let path = std::env::temp_dir().join(format!(
            "loaf-schema-{}-{}.sqlite3",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let c = Connection::open(&path).unwrap();
        c.pragma_update(None, "user_version", 99).unwrap();
        drop(c);
        assert!(open(&path).is_err());
        let c = Connection::open(&path).unwrap();
        assert_eq!(
            c.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
                .unwrap(),
            99
        );
        drop(c);
        std::fs::remove_file(path).unwrap();
    }
}
