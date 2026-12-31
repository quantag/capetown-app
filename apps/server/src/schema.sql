-- Copyright 2026 Quantag IT Solutions GmbH
-- SPDX-License-Identifier: Apache-2.0

-- GateCape relay schema. The server stores public keys, metadata and ciphertext only.
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub    text UNIQUE NOT NULL,
  email         text NOT NULL,
  name          text NOT NULL DEFAULT '',
  picture       text NOT NULL DEFAULT '',
  identity_key  bytea,               -- Ed25519 public identity key (raw 32 bytes)
  identity_epoch int NOT NULL DEFAULT 0, -- bumps when the user starts a new identity
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_email ON users (lower(email));
ALTER TABLE users ADD COLUMN IF NOT EXISTS username text; -- optional public @handle, unique ignoring case
CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users (lower(username));
ALTER TABLE users ADD COLUMN IF NOT EXISTS public boolean NOT NULL DEFAULT false; -- listed in Browse (by @username)
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_avatar text; -- photo a public profile chose to show in Browse (not E2EE, by choice)
ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_avatar boolean NOT NULL DEFAULT false; -- hide the Google photo in Browse
ALTER TABLE users ADD COLUMN IF NOT EXISTS presence_hash bytea; -- sha256 of the token my contacts hold to see my online status; NULL = hidden
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy jsonb NOT NULL DEFAULT '{}'; -- the user's own privacy choices, read only by their devices

CREATE TABLE IF NOT EXISTS devices (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL DEFAULT '',
  signature_key bytea NOT NULL,      -- device MLS signature public key (Ed25519)
  cert          bytea,               -- identity-key signature over the device key; NULL while pending
  link_code     text,                -- short code shown while waiting for approval
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen     timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz
);
CREATE INDEX IF NOT EXISTS devices_user ON devices (user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  bytea PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id   uuid REFERENCES devices(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL
);

-- An identity reset that waits for its time; any approved device of the user can cancel it.
CREATE TABLE IF NOT EXISTS identity_resets (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  session_hash bytea NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  effective_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS key_packages (
  id         bigserial PRIMARY KEY,
  device_id  uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS key_packages_device ON key_packages (device_id);
-- Which MLS ciphersuite a key package is for: 'c' classical (X25519), 'pq' hybrid post-quantum (X-Wing).
-- A group has one suite, so a claim asks for one kind and never gets the other.
ALTER TABLE key_packages ADD COLUMN IF NOT EXISTS suite text NOT NULL DEFAULT 'c';

CREATE TABLE IF NOT EXISTS conversations (
  id          uuid PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('direct','group')),
  created_by  uuid NOT NULL REFERENCES users(id),
  epoch       bigint NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- One direct chat per pair of users: "<smaller userId>:<larger userId>".
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS direct_key text UNIQUE;
ALTER TABLE conversations ALTER COLUMN created_by DROP NOT NULL; -- cleared when its creator deletes their account
-- A channel: a group where only its owner and admins post. Who they are is known only inside the encrypted
-- group; the server knows just that it is a channel, so that an ordinary group can never be turned into one.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel boolean NOT NULL DEFAULT false;

-- Set on every chat when the database is brought back from a copy (deploy/mirror/mirror.py, restore-all): devices may
-- be ahead of this database, see the commit route.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS restored_at timestamptz;

-- SHA-256 of the commit the server accepted at each epoch. A device whose connection dropped while it submitted
-- a commit asks for it to learn whether its own commit was the one accepted. Rows are deleted after 30 days.
CREATE TABLE IF NOT EXISTS conversation_commits (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  epoch           bigint NOT NULL,
  hash            bytea NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, epoch)
);

-- Devices currently in the conversation's MLS group (as declared by committers).
CREATE TABLE IF NOT EXISTS conversation_devices (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  device_id       uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, device_id)
);
CREATE INDEX IF NOT EXISTS conversation_devices_user ON conversation_devices (user_id);

-- Per-device ciphertext queue. Rows are deleted on ack or after 30 days.
CREATE TABLE IF NOT EXISTS inbox (
  id              bigserial PRIMARY KEY,
  device_id       uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('application','commit','welcome')),
  sender_device   uuid,
  epoch           bigint,
  payload         bytea NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inbox_device ON inbox (device_id, id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  device_id  uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  endpoint   text NOT NULL,
  p256dh     text NOT NULL,
  auth       text NOT NULL
);

-- The same for the iPhone app, which Apple reaches by tokens of its own: one for notices, one that rings for a call.
CREATE TABLE IF NOT EXISTS native_push (
  device_id  uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  alert      text,
  voip       text
);

-- Wake-ups a device asked for, so a reminder of a scheduled call arrives while the app is closed.
-- Only the moment and the device: no chat, no topic, no participants. A row is deleted when it is sent.
CREATE TABLE IF NOT EXISTS wakeups (
  device_id  uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  at         timestamptz NOT NULL,
  PRIMARY KEY (device_id, at)
);
CREATE INDEX IF NOT EXISTS wakeups_at ON wakeups (at);

-- Chats a person does not want to be woken for while the app is closed (today: 1:1 chats with someone they blocked).
-- The server learns only "no push for this chat", not why. Messages are still delivered to the inbox as always.
CREATE TABLE IF NOT EXISTS quiet_chats (
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id  uuid NOT NULL,
  PRIMARY KEY (user_id, conversation_id)
);

-- Whose phone may ring in which chat: people who wrote there themselves. Anybody else's call arrives as a plain
-- notice, so a stranger cannot make a phone ring by opening chats. The people who are in a chat on the day this table
-- is made count as having written.
DO $$ BEGIN
  IF to_regclass('ring_ok') IS NULL THEN
    CREATE TABLE ring_ok (
      conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (conversation_id, user_id)
    );
    INSERT INTO ring_ok SELECT DISTINCT conversation_id, user_id FROM conversation_devices;
  END IF;
END $$;

-- Passkeys (WebAuthn): an optional second factor after Google, and a way to sign in on their own.
CREATE TABLE IF NOT EXISTS passkeys (
  id          text PRIMARY KEY,            -- credential id (base64url)
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key  bytea NOT NULL,
  counter     bigint NOT NULL DEFAULT 0,
  transports  text[] NOT NULL DEFAULT '{}',
  name        text NOT NULL DEFAULT 'Passkey',
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_used   timestamptz
);
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
-- One-time recovery codes for an account with passkeys. Only their hashes are kept.
CREATE TABLE IF NOT EXISTS recovery_codes (
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash bytea NOT NULL,
  used_at   timestamptz,
  PRIMARY KEY (user_id, code_hash)
);
-- Single-use WebAuthn challenges and the short-lived ticket between Google sign-in and the passkey step.
CREATE TABLE IF NOT EXISTS auth_challenges (
  value      text PRIMARY KEY,
  kind       text NOT NULL,                -- 'register' | 'login' | 'confirm' | 'ticket'
  user_id    uuid REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
-- What a step of signing in with an outside service has to remember until the next one (oidc.ts).
ALTER TABLE auth_challenges ADD COLUMN IF NOT EXISTS data jsonb;
-- When this session last proved who it is (sign-in, passkey or recovery code). Sensitive actions need it recent.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS fresh_at timestamptz;

-- ---------- roles, reports, suspension ----------
-- 'admin' is set only by a command on the server (src/cli.ts), never through the API. A role counts only while
-- the account has a passkey.
ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';
-- Suspended until this moment ('infinity': until an admin lifts it). Nothing of the account is deleted.
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_reason text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS appeal text;
-- Taken out of Browse by a moderator. The owner's own "public" switch does not bring the listing back.
ALTER TABLE users ADD COLUMN IF NOT EXISTS unlisted boolean NOT NULL DEFAULT false;
-- A passkey (not a recovery code, not a sign-in) was used on this session at this moment: needed for moderation.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS passkey_at timestamptz;

CREATE TABLE IF NOT EXISTS mod_invites (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  invited_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A report about an account. `evidence` holds messages the reporter chose to disclose: the only readable message
-- text this server ever stores. It is erased when the report is closed. `reporter` is kept for the limits only,
-- never shown to anyone, and erased 30 days after closing.
CREATE TABLE IF NOT EXISTS reports (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reporter   uuid REFERENCES users(id) ON DELETE SET NULL,
  reason     text NOT NULL,
  note       text,
  evidence   jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz,
  outcome    text
);
CREATE INDEX IF NOT EXISTS reports_open ON reports (target) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS reports_reporter ON reports (reporter, created_at);

-- What staff did. Rows are only ever added (in code: the API has no statement that changes or deletes one), and
-- each row carries the hash of the one before, so a removed or altered row shows when the chain is checked
-- (server-setup.sh modlog).
CREATE TABLE IF NOT EXISTS mod_log (
  id     bigserial PRIMARY KEY,
  at     timestamptz NOT NULL DEFAULT now(),
  actor  uuid,          -- NULL: the command on the server
  action text NOT NULL,
  target uuid,
  detail text NOT NULL DEFAULT '',
  prev   bytea,
  hash   bytea NOT NULL
);

-- A suspended account deleted itself: the suspension is kept for the same sign-in, by a hash of its id only, until
-- it runs out. Lifted for good by removing the row.
CREATE TABLE IF NOT EXISTS suspended_signins (
  sub_hash bytea PRIMARY KEY,
  until    timestamptz NOT NULL,
  reason   text NOT NULL
);

-- ---------- services in public profiles ----------
-- What a person with a public profile says they offer and need, and "open to work". Public by the owner's choice:
-- shown in Browse and readable by the server. Erased when the profile stops being public.
ALTER TABLE users ADD COLUMN IF NOT EXISTS offers text[] NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS needs text[] NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS open_to_work boolean NOT NULL DEFAULT false;
-- The public page of a public profile: its own lines (about, status), links, wanted games, and one "show" switch
-- per part. Not encrypted, by the owner's choice; erased with the services.
ALTER TABLE users ADD COLUMN IF NOT EXISTS page jsonb NOT NULL DEFAULT '{}';
-- The cover of the page (profiles.ts): a small JPEG with every note taken out, and when it was set.
ALTER TABLE users ADD COLUMN IF NOT EXISTS cover bytea;
ALTER TABLE users ADD COLUMN IF NOT EXISTS cover_at bigint;

-- The service's own account (see official.ts). Set only by the command on the server host, never over the API.
ALTER TABLE users ADD COLUMN IF NOT EXISTS official boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_one_official ON users (official) WHERE official;
-- A session that came from a sign-in code made on another device of the official account (official.ts). Until its
-- device is approved it can do almost nothing, and it is deleted when that takes longer than 15 minutes.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS linked_at timestamptz;
-- When the end of an approved device's session was last moved on (auth.ts). NULL: still the end set at sign-in.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS extended_at timestamptz;
-- One-time permission for such a session to register one passkey, given at approval. Spent on first use.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS passkey_grant_until timestamptz;
-- One-time sign-in codes for it, made by that command. Only their hashes are kept.
CREATE TABLE IF NOT EXISTS service_codes (
  code_hash  bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

-- ---------- public channels ----------
-- A channel its owner made public: it is listed in the catalogue with the name, description and picture the owner
-- gave for that purpose (readable by every signed-in account), and anyone may ask to join. The posts stay inside
-- the encrypted group; the server gets only this listing.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS public boolean NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pub_title text;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pub_about text;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pub_icon text;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pub_since timestamptz;
-- Taken out of the catalogue by a moderator. The owner cannot make it public again.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pub_removed boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS conversations_public ON conversations (pub_since) WHERE public;
-- The channel is or was public, so strangers may be in it. From then on only its owner and admins may change who
-- is in it (see the commit route), and for that the owner tells the server who the admins are. A channel that was
-- never public keeps that to itself, as before.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pub_ever boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS channel_admins (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, user_id)
);

-- Someone asked to join a public channel and waits for a device of its owner or of an admin to add them. The
-- request is offered to one device at a time (lease_*). Rows go when the person is added, cancels, or after 7 days.
CREATE TABLE IF NOT EXISTS channel_joins (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  lease_device    uuid,
  lease_until     timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS channel_joins_user ON channel_joins (user_id);

-- People the owner keeps out of a channel: they cannot ask to join, and only the owner can add them again.
CREATE TABLE IF NOT EXISTS channel_bans (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, user_id)
);

-- A report about a public channel: `target` is its owner, `channel` the channel.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS channel uuid;

-- ---------- halls of fame ----------
-- The best results of the games, across everyone who chose to be listed (fame.ts). `fame_name` is the name a
-- person picked for the tables; NULL means they are in none and the server holds no result of theirs.
ALTER TABLE users ADD COLUMN IF NOT EXISTS fame_name text;
CREATE UNIQUE INDEX IF NOT EXISTS users_fame_name ON users (lower(fame_name));
-- Taken out by a moderator: cannot join again.
ALTER TABLE users ADD COLUMN IF NOT EXISTS fame_removed boolean NOT NULL DEFAULT false;
-- Whether this person's rows are also on the public web page of the halls (/games/fame/, read with no account).
-- False for everyone who joined before that page existed: they were told the tables are for people who use
-- GateCape, so they are asked first.
ALTER TABLE users ADD COLUMN IF NOT EXISTS fame_public boolean NOT NULL DEFAULT false;
-- One row per person, game and variant (board size, level): the best number. For the games for two it is the
-- number of games won.
CREATE TABLE IF NOT EXISTS fame_scores (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    text NOT NULL,
  opt     text NOT NULL DEFAULT '',
  v       integer NOT NULL,
  at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game, opt)
);
CREATE INDEX IF NOT EXISTS fame_scores_top ON fame_scores (game, opt, v);
-- Which games for two were already counted as won (a hash the app makes of the game; says nothing about the chat).
CREATE TABLE IF NOT EXISTS fame_wins (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    text NOT NULL,
  ref     bytea NOT NULL,
  at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game, ref)
);
CREATE INDEX IF NOT EXISTS fame_wins_day ON fame_wins (user_id, at);

-- Halls of single games: every finished game that stood among the first ten of its table when it ended has a row,
-- so one person can have several. `ref` is a random mark of the game from the app (a game sent twice counts once).
CREATE TABLE IF NOT EXISTS fame_runs (
  id      bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    text NOT NULL,
  opt     text NOT NULL DEFAULT '',
  v       integer NOT NULL,
  ref     text NOT NULL,
  at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ref)
);
CREATE INDEX IF NOT EXISTS fame_runs_top ON fame_runs (game, opt, v);
CREATE INDEX IF NOT EXISTS fame_runs_day ON fame_runs (user_id, at);
-- The best results kept before single games had rows move over, once: each becomes that person's first row.
-- Only the games named here (the ones with `runs` in fame.ts): a game that keeps one adding-up number per person
-- must never be in this list, or every start would empty its table.
WITH moved AS (
  DELETE FROM fame_scores WHERE game IN ('doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'rooftops', 'cellars', 'salvo') RETURNING user_id, game, opt, v, at
)
INSERT INTO fame_runs (user_id, game, opt, v, ref, at)
SELECT user_id, game, opt, v, 'best-' || game || '-' || opt, at FROM moved ON CONFLICT DO NOTHING;

-- Coins (coins.ts): sums per account, and what the last day of a change brought. No times, no list of events.
-- `earned` is all that ever came in, `before` the same as the day began (what others see), `n_before`
-- the number `n` as the day began (for whoever shows it exactly), `found` a bit per coin
-- found on the planet that day, `wins` random marks of the games won that day, `fame_before` what the halls had paid
-- when the account left them, `halls_seen` whether the places from before there were coins were looked at.
CREATE TABLE IF NOT EXISTS coins (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  n           integer NOT NULL DEFAULT 0 CHECK (n >= 0),
  earned      integer NOT NULL DEFAULT 0,
  before      integer NOT NULL DEFAULT 0,
  n_before    integer NOT NULL DEFAULT 0,
  day         date NOT NULL,
  found       integer NOT NULL DEFAULT 0,
  wins        jsonb NOT NULL DEFAULT '{}',
  chests      integer NOT NULL DEFAULT 0,
  fame_before integer NOT NULL DEFAULT 0,
  halls_seen  boolean NOT NULL DEFAULT false
);
-- The highest place a table of the halls has paid for, and how much it paid. Erased when the person leaves the halls.
CREATE TABLE IF NOT EXISTS coins_fame (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    text NOT NULL,
  opt     text NOT NULL DEFAULT '',
  place   integer NOT NULL,
  paid    integer NOT NULL,
  PRIMARY KEY (user_id, game, opt)
);

-- How often each game was played, by everybody together (plays.ts). Totals only: not who, not when.
CREATE TABLE IF NOT EXISTS game_plays (
  game text PRIMARY KEY,
  n    bigint NOT NULL
);

-- How many accounts have an app in their Favorites (favorites.ts). `mark` is a keyed hash of the account and the app, so
-- that a copy of the table alone names nobody; `key` says which key made it. No time. app_stars_day: the public numbers, drawn once a day.
CREATE TABLE IF NOT EXISTS app_stars (
  app  text NOT NULL,
  mark bytea PRIMARY KEY,
  key  text NOT NULL
);
CREATE TABLE IF NOT EXISTS app_stars_day (
  day    date PRIMARY KEY,
  counts jsonb NOT NULL
);

-- Screen time: how long an account had the app open and in use, one number per day of the person's own calendar
-- (screentime.ts). No times of day, no devices. Rows go after 90 days.
CREATE TABLE IF NOT EXISTS screen_time (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     date NOT NULL,
  ms      integer NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS screen_time_day ON screen_time (day);

-- App use (appuse.ts), only with APP_USE=1 and never of an account that switched it off: which account opened which game or
-- tool. app_use: per day, how many times and when last (to a quarter of an hour, or only the day). app_opens: each opening
-- in its order, with its length in bands. Nothing of what was done inside. Rows go after 90 days, or at once when it is switched off.
-- What an older version noted, before the Privacy page told of it, is not taken over: app_opens is new with that page.
DO $$ BEGIN IF to_regclass('app_opens') IS NULL AND to_regclass('app_use') IS NOT NULL THEN DELETE FROM app_use; END IF; END $$;
CREATE TABLE IF NOT EXISTS app_use_choice (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  yes     boolean NOT NULL,
  day     date NOT NULL
);
CREATE TABLE IF NOT EXISTS app_opens (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     date NOT NULL,
  n       smallint NOT NULL,
  app     text NOT NULL,
  at      timestamptz NOT NULL,
  long    smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, n)
);
CREATE INDEX IF NOT EXISTS app_opens_day ON app_opens (day);
CREATE TABLE IF NOT EXISTS app_use (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app     text NOT NULL,
  day     date NOT NULL,
  opens   integer NOT NULL,
  last_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, app, day)
);
CREATE INDEX IF NOT EXISTS app_use_day ON app_use (day);

-- Visits (visits.ts), only with VISITS=1: where somebody came from and what they did, with no account, no address and
-- nothing to recognise them by on another day. No time of day either, and random ids: visits.ts says why. For 90 days.
CREATE TABLE IF NOT EXISTS visits (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day       date NOT NULL,
  first     boolean NOT NULL,             -- this visitor's first visit of the day
  source    text NOT NULL,
  campaign  text NOT NULL,
  landing   text NOT NULL,
  country   text NOT NULL,                -- by the time zone the browser names
  lang      text NOT NULL,
  device    text NOT NULL,
  long      smallint NOT NULL DEFAULT 0,  -- under 10 s, 1 min, 5 min, 30 min, more
  steps     smallint NOT NULL DEFAULT 0,
  opened    boolean NOT NULL DEFAULT false,
  played    boolean NOT NULL DEFAULT false,
  login     boolean NOT NULL DEFAULT false, -- saw the sign-in
  signup    boolean NOT NULL DEFAULT false, -- made an account
  member    boolean NOT NULL DEFAULT false, -- had one before
  last_kind text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS visits_day ON visits (day);
CREATE TABLE IF NOT EXISTS visit_steps (
  visit_id uuid NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  n        smallint NOT NULL,
  kind     text NOT NULL,
  name     text NOT NULL,
  PRIMARY KEY (visit_id, n)
);
-- Apps opened and games begun by people who are signed in: a number per day, tied to no visit.
CREATE TABLE IF NOT EXISTS visit_sums (
  day  date NOT NULL,
  kind text NOT NULL,
  app  text NOT NULL,
  n    integer NOT NULL,
  PRIMARY KEY (day, kind, app)
);
-- What this server refuses that looks like an attack (attacks.ts): sums per hour, and apart from them, only when switched
-- on, the addresses behind very many refusals. Neither holds an account or joins to a visit.
CREATE TABLE IF NOT EXISTS attack_sums (
  hour timestamptz NOT NULL,
  kind text NOT NULL,
  what text NOT NULL,
  n    bigint NOT NULL,
  PRIMARY KEY (hour, kind, what)
);
CREATE TABLE IF NOT EXISTS attack_sources (
  day     date NOT NULL,
  address text NOT NULL,
  kind    text NOT NULL,
  n       bigint NOT NULL,
  PRIMARY KEY (day, address, kind)
);

-- Lines of the SSH client (ssh.ts), for 14 days: who, when, and a keyed hash of the address. It answers "which account
-- was that?" when somebody names an address in a complaint, and nothing without one.
CREATE TABLE IF NOT EXISTS ssh_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS ssh_lines_target ON ssh_lines (target, at);
CREATE INDEX IF NOT EXISTS ssh_lines_at ON ssh_lines (at);

-- Lines of the Mail tool (mail.ts), kept the same way and as long: who, when, and a keyed hash of the mail server's
-- address and port. Not which mailbox, and nothing of the letters: those are encrypted between the browser and the mail server.
CREATE TABLE IF NOT EXISTS mail_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS mail_lines_target ON mail_lines (target, at);
CREATE INDEX IF NOT EXISTS mail_lines_at ON mail_lines (at);

-- Lines of the Tester (tester.ts), kept the same way and as long: who, when, and a keyed hash of the service's address
-- and port. Nothing of a request or an answer: those are encrypted between the browser and the service.
CREATE TABLE IF NOT EXISTS tester_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS tester_lines_target ON tester_lines (target, at);
CREATE INDEX IF NOT EXISTS tester_lines_at ON tester_lines (at);

-- Lines of DB, the client for PostgreSQL databases (pg.ts), kept the same way and as long: who, when, and a keyed hash
-- of the database's address and port. Nothing of a sign-in, a statement or a row: those are encrypted between the
-- browser and the database.
CREATE TABLE IF NOT EXISTS db_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS db_lines_target ON db_lines (target, at);
CREATE INDEX IF NOT EXISTS db_lines_at ON db_lines (at);

-- Lines of the Calendar to calendars of other services (tester.ts, CALENDAR), kept the same way and as long.
CREATE TABLE IF NOT EXISTS calendar_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS calendar_lines_target ON calendar_lines (target, at);
CREATE INDEX IF NOT EXISTS calendar_lines_at ON calendar_lines (at);

-- Lines of Mail to the sites of a letter's pictures (tester.ts, PICTURES), kept the same way and as long.
CREATE TABLE IF NOT EXISTS picture_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS picture_lines_target ON picture_lines (target, at);
CREATE INDEX IF NOT EXISTS picture_lines_at ON picture_lines (at);

-- Lines of MultiAI to AI services that a person named themselves (tester.ts, AI), kept the same way and as long.
CREATE TABLE IF NOT EXISTS ai_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_lines_target ON ai_lines (target, at);
CREATE INDEX IF NOT EXISTS ai_lines_at ON ai_lines (at);

-- Lines of Git to git servers over https (tester.ts, GIT), kept the same way and as long.
CREATE TABLE IF NOT EXISTS git_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS git_lines_target ON git_lines (target, at);
CREATE INDEX IF NOT EXISTS git_lines_at ON git_lines (at);

-- Lines to people's own OpenVPN servers, for the SSH client (vpn.ts), kept the same way and as long: who, when, and a
-- keyed hash of the VPN server's address and port. Nothing of what passed: that is encrypted between the browser and
-- the VPN server.
CREATE TABLE IF NOT EXISTS vpn_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS vpn_lines_target ON vpn_lines (target, at);
CREATE INDEX IF NOT EXISTS vpn_lines_at ON vpn_lines (at);

-- Checks of the Monitor tool (probe.ts), kept the same way and as long: one row for an account's first check of an
-- address and port in a day, with the keyed hash of that address. Not which site or page, and no result.
CREATE TABLE IF NOT EXISTS probe_lines (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  target  bytea NOT NULL
);
CREATE INDEX IF NOT EXISTS probe_lines_target ON probe_lines (target, at);
CREATE INDEX IF NOT EXISTS probe_lines_at ON probe_lines (at);

-- Sites and servers that a person asked this server to watch around the clock (watch.ts), for alerts while their app
-- is closed. The only place where an address of the Monitor is kept on the server, and only after the person turned
-- it on for that one. No password and no key. A row ends when they turn it off, with the account, or by itself when
-- no device of theirs asked for it for 90 days.
CREATE TABLE IF NOT EXISTS probe_watches (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id         uuid NOT NULL,
  kind       text NOT NULL,
  url        text,
  host       text NOT NULL,
  port       int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  touched_at timestamptz NOT NULL DEFAULT now(),
  next_at    timestamptz NOT NULL DEFAULT now(),
  fails      int NOT NULL DEFAULT 0,
  oks        int NOT NULL DEFAULT 0,
  down       boolean NOT NULL DEFAULT false,
  told       boolean NOT NULL DEFAULT false,
  cert_told  int,
  since      timestamptz,
  why        text,
  status     int,
  ms         int,
  cert_until timestamptz,
  checked_at timestamptz,
  lined_on   date,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS probe_watches_next ON probe_watches (next_at);
-- Servers that report by themselves (beat.ts): a line in their cron calls /beat/<token>. `token` is the hash of the
-- secret in that address; `name` the label the person gave the server, for the alert. No address of the server.
CREATE TABLE IF NOT EXISTS probe_beats (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id         uuid NOT NULL,
  token      text NOT NULL UNIQUE,
  name       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  touched_at timestamptz NOT NULL DEFAULT now(),
  last_at    timestamptz,
  down       boolean NOT NULL DEFAULT false,
  since      timestamptz,
  PRIMARY KEY (user_id, id)
);
-- An API (kind 'api'): what its answer is to hold, as the person set it (probe.ts, Want). No key and no header.
ALTER TABLE probe_watches ADD COLUMN IF NOT EXISTS want jsonb;

-- The Public part of a profile's gallery (gallery.ts). `file` and `thumb` hold the keys of the files: public, not
-- end-to-end encrypted. `removed`: a moderator took it down, for this reason; the files are gone, the owner sees the line.
CREATE TABLE IF NOT EXISTS public_media (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT clock_timestamp(),
  caption text,
  dur     real,
  file    jsonb,
  thumb   jsonb,
  removed text
);
CREATE INDEX IF NOT EXISTS public_media_user ON public_media (user_id, at DESC);
-- The entry a report is about, if it is about one.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS media uuid;

-- Links to single photos and videos of a private gallery (shares.ts). `for_user` has no foreign key on purpose: if
-- that account is deleted the link must stay bound to it, and never become a link for everybody.
CREATE TABLE IF NOT EXISTS gallery_shares (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  for_user   uuid,
  item       uuid NOT NULL,
  sealed     text NOT NULL,
  box        text NOT NULL,
  files      uuid[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gallery_shares_item ON gallery_shares (user_id, item);

-- ---------- ways to sign in ----------
-- An account is ours; a way to sign in only leads to it. One account can have several ways (today: Google
-- accounts), one way leads to one account, and ways are never matched by email. No password is kept anywhere:
-- "subject" is the permanent id the outside service gives for the person, which opens nothing by itself.
-- users.google_sub stays filled with the way the account was made with (or the oldest one left), so that a server
-- of an earlier version still finds every account.
CREATE TABLE IF NOT EXISTS sign_ins (
  id        uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  kind      text NOT NULL,           -- 'google', 'microsoft', 'orcid'; 'passkey': the account opens with its passkeys alone (ownsign.ts); 'dev' for the development login
  subject   text NOT NULL,
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email     text NOT NULL DEFAULT '', -- as the service gave it at the last sign-in; shown only to the owner
  added_at  timestamptz NOT NULL DEFAULT now(),
  last_used timestamptz,
  PRIMARY KEY (kind, subject)
);
CREATE INDEX IF NOT EXISTS sign_ins_user ON sign_ins (user_id);
-- Accounts from before this table (and any made by an earlier version of the server since) get their one way.
-- Only accounts that have none: a way the owner removed later is not brought back.
INSERT INTO sign_ins (kind, subject, user_id, email, added_at)
  SELECT CASE WHEN u.google_sub LIKE 'dev:%' THEN 'dev' ELSE 'google' END,
         CASE WHEN u.google_sub LIKE 'dev:%' THEN substr(u.google_sub, 5) ELSE u.google_sub END, u.id, u.email, u.created_at
    FROM users u
   WHERE NOT u.official AND u.google_sub NOT LIKE 'official:%' AND u.google_sub NOT LIKE 'passkey:%' AND NOT EXISTS (SELECT 1 FROM sign_ins s WHERE s.user_id = u.id)
  ON CONFLICT (kind, subject) DO NOTHING;

-- Several API nodes on one database (multi-node backend).
-- Keys that every node must have alike, such as the one that signs attachment links: made once by whichever node
-- starts first, read by the others. Never an account's key, and nothing that protects what people write.
CREATE TABLE IF NOT EXISTS node_secrets (
  name       TEXT PRIMARY KEY,
  value      BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Housekeeping jobs: which node took the current run and how the last one ended, so that a job runs once per
-- interval and not once on every node (jobs.ts). Names and times only.
CREATE TABLE IF NOT EXISTS job_runs (
  name     TEXT PRIMARY KEY,
  taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  taken_by TEXT NOT NULL DEFAULT '',
  ok_at    TIMESTAMPTZ,
  overdue  INT NOT NULL DEFAULT 0
);
-- What schema.sql looked like when it was last applied (its hash): a node that starts and finds its own version
-- here does not apply it again (db.ts).
CREATE TABLE IF NOT EXISTS schema_state (
  one  BOOLEAN PRIMARY KEY DEFAULT true CHECK (one),
  hash TEXT NOT NULL,
  at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Uploaded files (ciphertext): whose, until when, kept or not, and which stores hold the bytes (files.ts). Before
-- this table the same was in a small file beside each upload; those files are still written, as a second record.
-- `owner` is no reference on purpose: the files of a deleted account are removed by the code that deletes it.
CREATE TABLE IF NOT EXISTS attachments (
  id         UUID PRIMARY KEY,
  owner      UUID NOT NULL,
  exp        TIMESTAMPTZ,
  keep       BOOLEAN NOT NULL DEFAULT false,
  size       BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  stores     TEXT[] NOT NULL DEFAULT '{}',
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS attachments_owner ON attachments (owner);
CREATE INDEX IF NOT EXISTS attachments_deleted ON attachments (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS attachments_kept ON attachments (owner) WHERE keep AND deleted_at IS NULL;

-- The Disk (disk.ts): a small drive per account. Its files are rows of `attachments` with `disk`: they have no time
-- of their own and their own limit. What the files are called and in which folder they lie is sealed on the
-- owner's devices (`meta`); the server sees how many things there are, how large the files are and when they changed.
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS disk BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS attachments_disk ON attachments (owner) WHERE disk AND deleted_at IS NULL;
-- One key per account, made on a device. `kid` names it; `wrap` is that key sealed with the recovery code.
CREATE TABLE IF NOT EXISTS disk_heads (
  user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  kid        TEXT NOT NULL,
  wrap       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- A file or a folder. `file` is null for a folder.
CREATE TABLE IF NOT EXISTS disk_items (
  id      UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file    UUID UNIQUE,
  size    BIGINT NOT NULL DEFAULT 0,
  meta    TEXT NOT NULL,
  v       INT NOT NULL DEFAULT 1,
  at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS disk_items_user ON disk_items (user_id);
-- The files of chats, which the account's devices put on the Disk by themselves. `tag`: which file of a chat a row came
-- from, in a form only the account's devices can make, so that each file goes in once. The tag outlives its row: what
-- the person deleted from the Disk, or somebody deleted from the chat, does not come back. `keep`: for as long as the
-- account is there (a file of Saved Messages, whose upload has no end); the others go once the chat's upload is long gone.
CREATE TABLE IF NOT EXISTS disk_tags (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  item    UUID,
  keep    BOOLEAN NOT NULL DEFAULT false,
  at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tag)
);
CREATE INDEX IF NOT EXISTS disk_tags_at ON disk_tags (at);

-- ---------- business accounts ----------
-- A business is a page of its own with its own @username, run by several people: whoever made it is its owner and
-- invites others, each with a role (business.ts). Nothing of it is encrypted: it is public by its nature.
-- Its @username shares one space with the people's (checked in business.ts and at /me/username).
CREATE TABLE IF NOT EXISTS businesses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username    text NOT NULL,
  name        text NOT NULL,
  category    text NOT NULL DEFAULT '',
  page        jsonb NOT NULL DEFAULT '{}', -- about, address, hours, tz, phone, email, website
  logo        text,                        -- a small picture as a data address, like users.public_avatar
  cover       bytea,
  cover_at    bigint,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  removed     boolean NOT NULL DEFAULT false -- taken down by a moderator: no page, no new chats
);
CREATE UNIQUE INDEX IF NOT EXISTS businesses_username ON businesses (lower(username));
-- Who runs a business. role: 'owner' (one), 'admin' (page, invitations, roles of staff), 'staff'.
-- state 'invited': asked, has not answered yet, and counts for nothing until they accept.
CREATE TABLE IF NOT EXISTS business_members (
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (role IN ('owner','admin','staff')),
  state       text NOT NULL CHECK (state IN ('invited','member')),
  invited_by  uuid,
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, user_id)
);
CREATE INDEX IF NOT EXISTS business_members_user ON business_members (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS business_members_owner ON business_members (business_id) WHERE role = 'owner';
-- Chats of a business: its company group (business_customer NULL), and one chat with each customer who wrote to
-- it. In both, the people of the business are kept in step with business_members by their own devices, and the
-- server lets nobody else be added (the commit route).
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS business uuid REFERENCES businesses(id) ON DELETE SET NULL;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS business_customer uuid;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_business_team ON conversations (business) WHERE business IS NOT NULL AND business_customer IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_business_customer ON conversations (business, business_customer) WHERE business_customer IS NOT NULL;
-- A report about a business (mod.ts); its target is the owner.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS business uuid;
-- The Market (market.ts): things for sale or wanted. Everything in a listing is public by its owner's choice, and
-- nothing of it is encrypted. `at` and `fresh` are milliseconds: when it was published, and when its owner last said
-- that it still holds (a listing is in the list for 60 days after that). `price` is in hundredths; NULL: not said.
CREATE TABLE IF NOT EXISTS market_listings (
  id        TEXT PRIMARY KEY,
  user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL DEFAULT 'sell',
  title     TEXT NOT NULL,
  body      TEXT NOT NULL DEFAULT '',
  price     BIGINT,
  currency  TEXT NOT NULL DEFAULT 'EUR',
  category  TEXT NOT NULL,
  place     TEXT NOT NULL DEFAULT '',
  state     TEXT NOT NULL DEFAULT 'open',
  photos    INT NOT NULL DEFAULT 0,
  photos_at BIGINT NOT NULL DEFAULT 0,
  at        BIGINT NOT NULL,
  fresh     BIGINT NOT NULL,
  removed   TEXT
);
CREATE INDEX IF NOT EXISTS market_listings_user ON market_listings (user_id);
CREATE INDEX IF NOT EXISTS market_listings_open ON market_listings (at DESC, id DESC) WHERE state='open' AND removed IS NULL;
CREATE TABLE IF NOT EXISTS market_photos (
  listing TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  n       INT NOT NULL,
  jpeg    BYTEA NOT NULL,
  thumb   BYTEA NOT NULL,
  bytes   INT NOT NULL,
  PRIMARY KEY (listing, n)
);
-- A listing of a business (its shop): shown under the business's name, changed by its people (market.ts).
ALTER TABLE market_listings ADD COLUMN IF NOT EXISTS business UUID REFERENCES businesses(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS market_listings_business ON market_listings (business, at DESC) WHERE business IS NOT NULL;
-- The listing a report is about, if it is about one.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS listing TEXT;

-- PC in Apps, Development (pc.ts): which account a machine belongs to. The id is a keyed hash. A deleted account leaves
-- its row behind with nobody in it, until the machine is erased.
CREATE TABLE IF NOT EXISTS pcs (
  id      text PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  made    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pcs_user ON pcs (user_id);
-- And when one was started, for 14 days, to answer complaints about what came from this server's address.
CREATE TABLE IF NOT EXISTS pc_starts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pc_starts_at ON pc_starts (at);

-- Accounts made here with a name and a passkey (ownsign.ts).
-- The domain a passkey belongs to for good. Those from before this column are of the first address; the server fills
-- it in at its start, because only its configuration knows that name (passkeys.ts).
ALTER TABLE passkeys ADD COLUMN IF NOT EXISTS rp_id text;
-- Added with a recovery key, and when: for a week it does not count as a proof that hurries anything.
ALTER TABLE passkeys ADD COLUMN IF NOT EXISTS by_key_at timestamptz;
-- The passkey this session was opened or last confirmed with.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS passkey_id text;
-- The spare key such an account's owner keeps: made on the device, here only its hash. It does not sign in, it only
-- lets a new passkey be added, once.
CREATE TABLE IF NOT EXISTS recovery_keys (
  user_id  uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key_hash bytea NOT NULL UNIQUE,
  made_at  timestamptz NOT NULL DEFAULT now()
);
-- Which account an outside way (Google, Microsoft, ORCID) speaks for, so that one of them does not lift the first days'
-- limits of many accounts made here (newcomer.ts). Only a hash of its id.
CREATE TABLE IF NOT EXISTS way_lifts (
  way_hash bytea PRIMARY KEY,
  user_id  uuid NOT NULL,
  at       timestamptz NOT NULL DEFAULT now()
);
-- ---------- houses on the kind planet ----------
-- What people built on their plot (houses.ts): a list of ready pieces, three bytes each; no text, no picture.
-- Everybody can see it. `v` is new at every change and never the same twice, on any plot.
CREATE SEQUENCE IF NOT EXISTS house_v;
CREATE TABLE IF NOT EXISTS houses (
  user_id   uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plot      integer NOT NULL UNIQUE CHECK (plot BETWEEN 1 AND 999),
  body      bytea NOT NULL CHECK (octet_length(body) <= 3600),
  v         bigint NOT NULL,
  show_name boolean NOT NULL DEFAULT false
);
-- A moderator took this account's house down: it takes no plot until then. Apart from the plot, so that giving it
-- back does not undo this.
CREATE TABLE IF NOT EXISTS house_bans (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reason  text NOT NULL,
  until   timestamptz NOT NULL
);
-- A report about a house keeps what was seen, because the owner can rebuild it. Erased when the report is closed.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS house integer;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS house_body bytea;

-- GateCape Village (city.ts). How many people were there in an hour, visitors and accounts: two sums, for 90 days.
CREATE TABLE IF NOT EXISTS city_hours (
  hour   timestamptz PRIMARY KEY,
  guests integer NOT NULL DEFAULT 0,
  users  integer NOT NULL DEFAULT 0
);
-- Somebody met there was blocked, perhaps one who shows no name: the two are never put into one room again.
CREATE TABLE IF NOT EXISTS city_blocks (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  other   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, other)
);
CREATE INDEX IF NOT EXISTS city_blocks_other ON city_blocks (other);

-- The mirror of the uploaded files on another server (deploy/mirror): one row, written by that program, read by the
-- monitor. No row: there is no mirror.
CREATE TABLE IF NOT EXISTS file_mirror (
  id    int PRIMARY KEY CHECK (id = 1),
  at    timestamptz NOT NULL,             -- when the other server last answered
  files bigint NOT NULL,
  bytes bigint NOT NULL,
  free  bigint NOT NULL,
  note  text NOT NULL DEFAULT ''          -- what is wrong, if anything is
);
-- For the admin's app Server: how large the drive there is, and the most the mirror may take of it. 0: not known.
ALTER TABLE file_mirror ADD COLUMN IF NOT EXISTS total bigint NOT NULL DEFAULT 0;
ALTER TABLE file_mirror ADD COLUMN IF NOT EXISTS room bigint NOT NULL DEFAULT 0;

-- The picture of all servers for the admin's app Server: which server runs which service, and what one server does
-- for another. A server's id is never its address: "main" is the first server, the others get theirs when they are
-- added (deploy/mirror, deploy/nodes.sh). `name` is the admin's own name for it (control.ts); nothing else is written
-- by the API. The programs on the first server that look after a service write its row (deploy/mirror/mirror.py).
CREATE TABLE IF NOT EXISTS servers (
  id   text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 40),
  at   timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL DEFAULT ''
);
-- kind: 'mirror' (holds every uploaded file of `of`), 'room' (adds room for files), 'dbcopy' (takes the encrypted
-- copies of the database of `of`); later the kinds of the service nodes. state: 'ok', 'off', 'emptying', 'failed';
-- whether it is late is for the reader to say, from `at` (when the service last answered; NULL: never).
-- facts: numbers by name (files, bytes, free, total, room, trial ...), no addresses and no paths.
CREATE TABLE IF NOT EXISTS services (
  server text NOT NULL REFERENCES servers(id) ON UPDATE CASCADE ON DELETE CASCADE,
  kind   text NOT NULL CHECK (kind ~ '^[a-z]{1,16}$'),
  of     text NOT NULL DEFAULT '',
  state  text NOT NULL DEFAULT 'ok' CHECK (state IN ('ok', 'off', 'emptying', 'failed')),
  at     timestamptz,
  note   text NOT NULL DEFAULT '',
  facts  jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (server, kind)
);
-- How many servers must hold each uploaded file. No row: one, there is only the first server.
CREATE TABLE IF NOT EXISTS storage_policy (
  id        int PRIMARY KEY CHECK (id = 1),
  copies    int NOT NULL CHECK (copies BETWEEN 1 AND 3),
  changed_at timestamptz NOT NULL DEFAULT now()
);
