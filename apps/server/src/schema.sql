-- Copyright 2026 Quantag IT Solutions GmbH
-- SPDX-License-Identifier: Apache-2.0

-- CapeTown relay schema. The server stores public keys, metadata and ciphertext only.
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
-- CapeTown, so they are asked first.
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

-- How often each game was played, by everybody together (plays.ts). Totals only: not who, not when.
CREATE TABLE IF NOT EXISTS game_plays (
  game text PRIMARY KEY,
  n    bigint NOT NULL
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
