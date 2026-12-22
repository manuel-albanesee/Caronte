PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
CREATE TABLE project(
 id TEXT PRIMARY KEY NOT NULL, version INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL CHECK(state IN ('active','paused','draining','blocked')),
 cap INTEGER NOT NULL CHECK(typeof(cap)='integer' AND cap>=0),
 singleton INTEGER UNIQUE NOT NULL DEFAULT 1 CHECK(singleton=1));
CREATE TABLE requests(
 key TEXT PRIMARY KEY NOT NULL, request_hash TEXT NOT NULL, response TEXT NOT NULL);
CREATE TABLE artifacts(
 id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL,
 uri TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), created_at TEXT NOT NULL);
CREATE TABLE tasks(
 id TEXT PRIMARY KEY NOT NULL, plan TEXT NOT NULL REFERENCES artifacts(id),
 mode TEXT NOT NULL CHECK(mode IN ('read','write')), worktree TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','ready','running','verifying','succeeded','failed','blocked','cancelled','stale')),
 priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 9), created_at TEXT NOT NULL,
 fence INTEGER NOT NULL DEFAULT 0, proof TEXT REFERENCES artifacts(id));
CREATE TABLE edges(
 task TEXT NOT NULL REFERENCES tasks(id), predecessor TEXT NOT NULL REFERENCES tasks(id),
 PRIMARY KEY(task,predecessor), CHECK(task<>predecessor));
CREATE INDEX successors ON edges(predecessor);
CREATE UNIQUE INDEX one_writer ON tasks(worktree)
 WHERE mode='write' AND state IN ('running','verifying');
CREATE TABLE attempts(
 id TEXT PRIMARY KEY NOT NULL, task TEXT NOT NULL REFERENCES tasks(id), fence INTEGER NOT NULL,
 provider TEXT NOT NULL, handle TEXT, lease_until TEXT NOT NULL, ended_at TEXT,
 UNIQUE(task,fence));
CREATE UNIQUE INDEX live_attempt ON attempts(task) WHERE ended_at IS NULL;
CREATE TABLE locks(
 worktree TEXT PRIMARY KEY NOT NULL, attempt TEXT UNIQUE NOT NULL REFERENCES attempts(id));
CREATE TABLE reservations(
 attempt TEXT PRIMARY KEY NOT NULL REFERENCES attempts(id), amount INTEGER NOT NULL
 CHECK(typeof(amount)='integer' AND amount>=0), pricing TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('open','pending','closed','released')));
CREATE TABLE ledger(
 ref TEXT PRIMARY KEY NOT NULL, attempt TEXT NOT NULL REFERENCES reservations(attempt),
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer'), source TEXT NOT NULL,
 reverses TEXT REFERENCES ledger(ref), CHECK(amount>=0 OR reverses IS NOT NULL));
CREATE VIEW available AS SELECT cap
 - COALESCE((SELECT SUM(amount) FROM ledger),0)
 - COALESCE((SELECT SUM(amount) FROM reservations WHERE state IN ('open','pending')),0)
 AS balance FROM project;
CREATE TRIGGER reserve_limit BEFORE INSERT ON reservations
 WHEN NEW.state<>'open' OR NEW.amount>COALESCE((SELECT balance FROM available),-1)
 BEGIN SELECT RAISE(ABORT,'BUDGET_BLOCKED'); END;
CREATE TABLE events(seq INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT UNIQUE NOT NULL,
 kind TEXT NOT NULL, entity TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE cursors(consumer TEXT PRIMARY KEY NOT NULL, last_seq INTEGER NOT NULL);
CREATE TABLE approvals(id TEXT PRIMARY KEY NOT NULL, actor TEXT NOT NULL,
 action TEXT NOT NULL, target TEXT NOT NULL, digest TEXT NOT NULL,
 expires_at TEXT NOT NULL, used_at TEXT);
CREATE TABLE effects(id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL,
 target TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('intent','confirmed','unknown','rejected')),
 remote_ref TEXT, evidence TEXT REFERENCES artifacts(id));
PRAGMA user_version=1;
COMMIT;
