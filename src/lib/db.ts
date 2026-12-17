import crypto from "node:crypto";
import { getDbClient, type DbClient } from "./db-adapter";
import { generateInviteCode, hashPasscode, verifyPasscode } from "./auth";
import {
  DEFAULT_CEREMONY_CONFIG,
  type CeremonyConfig,
  type IdentityMode,
  IndividualAnswerDetail,
  OptionResult,
  ParticipantAdmin,
  ParticipantPublic,
  Poll,
  PollQuestion,
  PollStatus,
  PollWrappedStats,
  QuestionOption,
  QuestionResult,
  QuestionType,
  ResultsPayload,
  SubmissionAnswerInput,
  SubmissionRecord,
} from "./types";

const SCHEMA_VERSION = 4;

const globalForDb = globalThis as unknown as {
  __ffSchemaVersion?: number;
  __ffSchemaPromise?: Promise<void>;
};

export async function getDb(): Promise<DbClient> {
  const client = getDbClient();
  if (globalForDb.__ffSchemaVersion !== SCHEMA_VERSION) {
    if (!globalForDb.__ffSchemaPromise) {
      globalForDb.__ffSchemaPromise = initializeSchemaAndSeed(client)
        .then(() => {
          globalForDb.__ffSchemaVersion = SCHEMA_VERSION;
        })
        .catch((err) => {
          globalForDb.__ffSchemaPromise = undefined;
          throw err;
        });
    }
    await globalForDb.__ffSchemaPromise;
  }
  return client;
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `poll-${crypto.randomBytes(2).toString("hex")}`;
}

async function initializeSchemaAndSeed(db: DbClient) {
  await db.execDDL(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      passcode_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS polls (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      welcome_headline TEXT NOT NULL,
      completion_headline TEXT NOT NULL,
      completion_message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
      identity_mode TEXT NOT NULL DEFAULT 'identified_pin'
        CHECK (identity_mode IN ('identified_pin', 'hybrid_unlinked', 'full_anonymous')),
      ceremony_unlocked INTEGER NOT NULL DEFAULT 0,
      allow_multiple_anonymous INTEGER NOT NULL DEFAULT 0,
      show_live_results INTEGER NOT NULL DEFAULT 0,
      ceremony_config TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      passcode_hash TEXT NOT NULL,
      pin_display TEXT NOT NULL,
      invite_code TEXT UNIQUE NOT NULL,
      voting_status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (voting_status IN ('not_started', 'in_progress', 'completed')),
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS poll_questions (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      question_type TEXT NOT NULL DEFAULT 'single_choice'
        CHECK (question_type IN ('single_choice', 'multiple_choice', 'short_text', 'long_text', 'rating', 'yes_no')),
      required INTEGER NOT NULL DEFAULT 1,
      min_selections INTEGER,
      max_selections INTEGER,
      special_instruction TEXT,
      theme_accent TEXT NOT NULL DEFAULT 'gold',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS question_options (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL REFERENCES poll_questions(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      description TEXT,
      avatar_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voting_sessions (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      participant_id TEXT UNIQUE NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      draft_answers TEXT NOT NULL DEFAULT '{}',
      current_question_index INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS poll_submissions (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      participant_id TEXT REFERENCES participants(id) ON DELETE SET NULL,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submission_answers (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES poll_submissions(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES poll_questions(id) ON DELETE CASCADE,
      option_id TEXT REFERENCES question_options(id) ON DELETE CASCADE,
      option_ids_json TEXT,
      text_value TEXT,
      rating_value INTEGER,
      UNIQUE (submission_id, question_id)
    );
  `);

  // Safe schema migrations for existing databases
  if (db.isPostgres) {
    await db.execDDL(`
      ALTER TABLE polls ADD COLUMN IF NOT EXISTS ceremony_config TEXT;
      ALTER TABLE poll_questions ADD COLUMN IF NOT EXISTS min_selections INTEGER;
      ALTER TABLE poll_questions ADD COLUMN IF NOT EXISTS max_selections INTEGER;
      ALTER TABLE poll_questions ADD COLUMN IF NOT EXISTS special_instruction TEXT;
      ALTER TABLE voting_sessions ADD COLUMN IF NOT EXISTS current_question_index INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE voting_sessions ADD COLUMN IF NOT EXISTS updated_at TEXT;
      ALTER TABLE participants ADD COLUMN IF NOT EXISTS phone TEXT;
    `);
  } else {
    const pCols = await db.queryAll<{ name: string }>("PRAGMA table_info(polls)");
    const pColNames = new Set(pCols.map((c) => c.name));
    if (!pColNames.has("ceremony_config")) {
      await db.execDDL("ALTER TABLE polls ADD COLUMN ceremony_config TEXT;");
    }
    const qCols = await db.queryAll<{ name: string }>("PRAGMA table_info(poll_questions)");
    const qColNames = new Set(qCols.map((c) => c.name));
    if (!qColNames.has("min_selections")) {
      await db.execDDL("ALTER TABLE poll_questions ADD COLUMN min_selections INTEGER;");
    }
    if (!qColNames.has("max_selections")) {
      await db.execDDL("ALTER TABLE poll_questions ADD COLUMN max_selections INTEGER;");
    }
    if (!qColNames.has("special_instruction")) {
      await db.execDDL("ALTER TABLE poll_questions ADD COLUMN special_instruction TEXT;");
    }
    const vsCols = await db.queryAll<{ name: string }>("PRAGMA table_info(voting_sessions)");
    const vsColNames = new Set(vsCols.map((c) => c.name));
    if (!vsColNames.has("current_question_index")) {
      await db.execDDL("ALTER TABLE voting_sessions ADD COLUMN current_question_index INTEGER NOT NULL DEFAULT 0;");
    }
    if (!vsColNames.has("updated_at")) {
      await db.execDDL("ALTER TABLE voting_sessions ADD COLUMN updated_at TEXT;");
    }
    const partCols = await db.queryAll<{ name: string }>("PRAGMA table_info(participants)");
    if (!new Set(partCols.map((c) => c.name)).has("phone")) {
      await db.execDDL("ALTER TABLE participants ADD COLUMN phone TEXT;");
    }
  }
}

function parseCeremonyConfig(raw: unknown): CeremonyConfig {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ...DEFAULT_CEREMONY_CONFIG, question_copy: {} };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CeremonyConfig>;
    return {
      ...DEFAULT_CEREMONY_CONFIG,
      ...parsed,
      enabled_pranks: Array.isArray(parsed.enabled_pranks)
        ? parsed.enabled_pranks
        : DEFAULT_CEREMONY_CONFIG.enabled_pranks,
      question_copy:
        parsed.question_copy && typeof parsed.question_copy === "object"
          ? parsed.question_copy
          : {},
    };
  } catch {
    return { ...DEFAULT_CEREMONY_CONFIG, question_copy: {} };
  }
}

function mapPollRow(row: Record<string, unknown>): Poll {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description),
    welcome_headline: String(row.welcome_headline),
    completion_headline: String(row.completion_headline),
    completion_message: String(row.completion_message),
    status: row.status as PollStatus,
    identity_mode: row.identity_mode as IdentityMode,
    ceremony_unlocked: Boolean(row.ceremony_unlocked),
    allow_multiple_anonymous: Boolean(row.allow_multiple_anonymous),
    show_live_results: Boolean(row.show_live_results),
    ceremony_config: parseCeremonyConfig(row.ceremony_config),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

// =============================================================================
// Polls Queries & Mutations
// =============================================================================

export async function listPolls(): Promise<Poll[]> {
  const db = await getDb();
  const rows = (await db.queryAll("SELECT * FROM polls ORDER BY created_at ASC")) as Record<string, unknown>[];
  return rows.map(mapPollRow);
}

export async function getDefaultPoll(): Promise<Poll | null> {
  const polls = await listPolls();
  return polls[0] ?? null;
}

export async function getPollByIdOrSlug(idOrSlug?: string | null): Promise<Poll | null> {
  const db = await getDb();
  if (!idOrSlug) return await getDefaultPoll();
  const row = (await db.queryOne("SELECT * FROM polls WHERE id = ? OR slug = ? LIMIT 1", [idOrSlug, idOrSlug])) as Record<string, unknown> | undefined;
  return row ? mapPollRow(row) : null;
}

export async function createPoll(input: {
  title: string;
  description?: string;
  identity_mode?: IdentityMode;
  welcome_headline?: string;
}): Promise<Poll> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  let slug = slugify(input.title);
  const existing = (await db.queryOne("SELECT id FROM polls WHERE slug = ?", [slug]));
  if (existing) {
    slug = `${slug}-${crypto.randomBytes(2).toString("hex")}`;
  }

  (await db.execute(
    `INSERT INTO polls (
      id, slug, title, description, welcome_headline,
      completion_headline, completion_message, status,
      identity_mode, ceremony_unlocked, allow_multiple_anonymous, show_live_results,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, 0, ?, 0, ?, ?)`
  , [id,
    slug,
    input.title.trim(),
    input.description?.trim() || "Share your responses below.",
    input.welcome_headline?.trim() || "It's your time to weigh in.",
    "Response recorded.",
    "Your submission has been saved. Thank you for participating.",
    input.identity_mode || "identified_pin",
    input.identity_mode === "full_anonymous" ? 1 : 0,
    now,
    now]));

  return (await getPollByIdOrSlug(id))!;
}

export async function updatePoll(
  pollId: string,
  updates: Partial<{
    title: string;
    description: string;
    welcome_headline: string;
    completion_headline: string;
    completion_message: string;
    status: PollStatus;
    identity_mode: IdentityMode;
    ceremony_unlocked: boolean;
    allow_multiple_anonymous: boolean;
    show_live_results: boolean;
    ceremony_config: Partial<CeremonyConfig>;
  }>
): Promise<Poll | null> {
  const db = await getDb();
  const current = await getPollByIdOrSlug(pollId);
  if (!current) return null;
  const now = new Date().toISOString();
  const mergedConfig: CeremonyConfig = updates.ceremony_config
    ? {
        ...(current.ceremony_config ?? DEFAULT_CEREMONY_CONFIG),
        ...updates.ceremony_config,
        question_copy: {
          ...(current.ceremony_config?.question_copy ?? {}),
          ...(updates.ceremony_config.question_copy ?? {}),
        },
      }
    : current.ceremony_config ?? DEFAULT_CEREMONY_CONFIG;

  (await db.execute(
    `UPDATE polls SET
      title = ?, description = ?, welcome_headline = ?,
      completion_headline = ?, completion_message = ?,
      status = ?, identity_mode = ?,
      ceremony_unlocked = ?, allow_multiple_anonymous = ?, show_live_results = ?,
      ceremony_config = ?, updated_at = ?
     WHERE id = ?`
  , [updates.title ?? current.title,
    updates.description ?? current.description,
    updates.welcome_headline ?? current.welcome_headline,
    updates.completion_headline ?? current.completion_headline,
    updates.completion_message ?? current.completion_message,
    updates.status ?? current.status,
    updates.identity_mode ?? current.identity_mode,
    updates.ceremony_unlocked !== undefined
      ? updates.ceremony_unlocked
        ? 1
        : 0
      : current.ceremony_unlocked
      ? 1
      : 0,
    updates.allow_multiple_anonymous !== undefined
      ? updates.allow_multiple_anonymous
        ? 1
        : 0
      : current.allow_multiple_anonymous
      ? 1
      : 0,
    updates.show_live_results !== undefined
      ? updates.show_live_results
        ? 1
        : 0
      : current.show_live_results
      ? 1
      : 0,
    JSON.stringify(mergedConfig),
    now,
    current.id]));

  return await getPollByIdOrSlug(current.id);
}

export async function deletePoll(pollId: string): Promise<boolean> {
  const db = await getDb();
  const count = (await db.queryOne("SELECT COUNT(*) as cnt FROM polls")) as { cnt: number };
  if (count.cnt <= 1) return false;
  const res = (await db.execute("DELETE FROM polls WHERE id = ?", [pollId]));
  return res.changes > 0;
}

// =============================================================================
// Participants & Auth
// =============================================================================

export async function listParticipantsPublic(pollId: string): Promise<ParticipantPublic[]> {
  const db = await getDb();
  const rows = (await db.queryAll(
    "SELECT id, name, voting_status, email FROM participants WHERE poll_id = ? ORDER BY name ASC",
    [pollId]
  )) as {
    id: string;
    name: string;
    voting_status: ParticipantPublic["voting_status"];
    email: string | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    voting_status: r.voting_status,
    has_email: Boolean(r.email && r.email.trim().length > 0),
  }));
}

export async function getParticipantByInviteCode(
  code: string
): Promise<{ id: string; poll_id: string; name: string; voting_status: string } | null> {
  const db = await getDb();
  const row = (await db.queryOne(
    "SELECT id, poll_id, name, voting_status FROM participants WHERE UPPER(invite_code) = UPPER(?)",
    [code.trim()]
  )) as
    | { id: string; poll_id: string; name: string; voting_status: string }
    | null;
  return row ?? null;
}

export async function getParticipantAuthRecord(participantId: string) {
  const db = await getDb();
  return (await db.queryOne(
    "SELECT id, poll_id, name, email, passcode_hash, pin_display, invite_code, voting_status FROM participants WHERE id = ?",
    [participantId]
  )) as
    | {
        id: string;
        poll_id: string;
        name: string;
        email: string | null;
        passcode_hash: string;
        pin_display: string;
        invite_code: string;
        voting_status: string;
      }
    | null;
}

export async function getParticipantAdminById(
  participantId: string
): Promise<ParticipantAdmin | null> {
  const db = await getDb();
  return (await db.queryOne(
    `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
     FROM participants WHERE id = ?`,
    [participantId]
  )) as ParticipantAdmin | null;
}

export async function getParticipantPublicById(
  participantId: string
): Promise<(ParticipantPublic & { poll_id: string }) | null> {
  const db = await getDb();
  const row = (await db.queryOne(
    "SELECT id, poll_id, name, voting_status FROM participants WHERE id = ?",
    [participantId]
  )) as (ParticipantPublic & { poll_id: string }) | null;
  return row ?? null;
}

export async function startOrResumeVotingSession(
  pollId: string,
  participantId: string
): Promise<Record<string, SubmissionAnswerInput>> {
  const db = await getDb();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  (await db.execute(
    `UPDATE participants
     SET voting_status = CASE WHEN voting_status = 'not_started' THEN 'in_progress' ELSE voting_status END,
         started_at = COALESCE(started_at, ?)
     WHERE id = ? AND voting_status <> 'completed'`
  , [now, participantId]));

  const existing = (await db.queryOne("SELECT draft_answers FROM voting_sessions WHERE participant_id = ?", [participantId])) as { draft_answers: string } | undefined;

  if (existing) {
    try {
      return JSON.parse(existing.draft_answers) as Record<string, SubmissionAnswerInput>;
    } catch {
      return {};
    }
  }

  (await db.execute(
    `INSERT INTO voting_sessions (id, poll_id, participant_id, draft_answers, current_question_index, updated_at, expires_at, created_at)
     VALUES (?, ?, ?, '{}', 0, ?, ?, ?)`
  , [crypto.randomUUID(), pollId, participantId, now, expiresAt, now]));

  return {};
}

export async function getVotingSessionProgress(
  participantId: string
): Promise<{ currentQuestionIndex: number }> {
  const db = await getDb();
  const row = (await db.queryOne("SELECT current_question_index FROM voting_sessions WHERE participant_id = ?", [participantId])) as { current_question_index: number } | undefined;
  return { currentQuestionIndex: row?.current_question_index ?? 0 };
}

export async function saveDraftAnswers(
  participantId: string,
  draft: Record<string, SubmissionAnswerInput>,
  currentQuestionIndex?: number
) {
  const db = await getDb();
  const participant = await getParticipantPublicById(participantId);
  if (!participant || participant.voting_status === "completed") return;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();
  const draftJson = JSON.stringify(draft);
  const idx =
    typeof currentQuestionIndex === "number" && Number.isFinite(currentQuestionIndex)
      ? Math.max(0, Math.floor(currentQuestionIndex))
      : 0;

  await db.execute(
    `UPDATE participants
     SET voting_status = CASE WHEN voting_status = 'not_started' THEN 'in_progress' ELSE voting_status END,
         started_at = COALESCE(started_at, ?)
     WHERE id = ? AND voting_status <> 'completed'`,
    [now, participantId]
  );

  if (typeof currentQuestionIndex === "number" && Number.isFinite(currentQuestionIndex)) {
    await db.execute(
      `INSERT INTO voting_sessions (id, poll_id, participant_id, draft_answers, current_question_index, updated_at, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (participant_id) DO UPDATE SET
         draft_answers = EXCLUDED.draft_answers,
         current_question_index = EXCLUDED.current_question_index,
         updated_at = EXCLUDED.updated_at`,
      [crypto.randomUUID(), participant.poll_id, participantId, draftJson, idx, now, expiresAt, now]
    );
  } else {
    await db.execute(
      `INSERT INTO voting_sessions (id, poll_id, participant_id, draft_answers, current_question_index, updated_at, expires_at, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)
       ON CONFLICT (participant_id) DO UPDATE SET
         draft_answers = EXCLUDED.draft_answers,
         updated_at = EXCLUDED.updated_at`,
      [crypto.randomUUID(), participant.poll_id, participantId, draftJson, now, expiresAt, now]
    );
  }
}

// =============================================================================
// Questions & Options
// =============================================================================

export async function listQuestionsWithOptions(pollId: string): Promise<PollQuestion[]> {
  const db = await getDb();
  const questions = (await db.queryAll(
      `SELECT id, poll_id, title, description, question_type, required,
              min_selections, max_selections, special_instruction, theme_accent, sort_order
       FROM poll_questions WHERE poll_id = ? ORDER BY sort_order ASC, created_at ASC`
    , [pollId])) as unknown as (Omit<PollQuestion, "options" | "required"> & {
    required: number;
  })[];

  const options = (await db.queryAll(
      `SELECT o.id, o.question_id, o.label, o.description, o.avatar_url, o.sort_order
       FROM question_options o
       JOIN poll_questions q ON q.id = o.question_id
       WHERE q.poll_id = ?
       ORDER BY o.sort_order ASC, o.created_at ASC`
    , [pollId])) as unknown as QuestionOption[];

  const byQ = new Map<string, QuestionOption[]>();
  for (const opt of options) {
    const list = byQ.get(opt.question_id) ?? [];
    list.push(opt);
    byQ.set(opt.question_id, list);
  }

  return questions.map((q) => ({
    ...q,
    required: Boolean(q.required),
    options: byQ.get(q.id) ?? [],
  }));
}

// =============================================================================
// Atomic Submission (Supports Identified, Hybrid Unlinked, and Full Anonymous)
// =============================================================================

export class SubmissionError extends Error {
  constructor(
    public code: "POLL_CLOSED" | "ALREADY_SUBMITTED" | "INCOMPLETE" | "INVALID_ANSWER",
    message: string
  ) {
    super(message);
  }
}

export async function submitPollResponse(params: {
  pollId: string;
  participantId: string | null;
  answers: SubmissionAnswerInput[];
}): Promise<{ submittedAt: string; submissionId: string }> {
  const db = await getDb();
  const now = new Date().toISOString();
  const questions = await listQuestionsWithOptions(params.pollId);

  return db.transaction(async (tx) => {
    const pollRow = await tx.queryOne<Record<string, unknown>>(
      "SELECT * FROM polls WHERE id = ?",
      [params.pollId]
    );
    if (!pollRow) {
      throw new SubmissionError("POLL_CLOSED", "Poll not found.");
    }
    const poll = mapPollRow(pollRow);
    if (poll.status !== "open") {
      throw new SubmissionError("POLL_CLOSED", "This poll is currently closed.");
    }

    if (poll.identity_mode !== "full_anonymous") {
      if (!params.participantId) {
        throw new SubmissionError("INVALID_ANSWER", "Participant verification required.");
      }
      const updateRes = await tx.execute(
        `UPDATE participants
         SET voting_status = 'completed',
             completed_at = ?
         WHERE id = ? AND poll_id = ? AND voting_status <> 'completed'`,
        [now, params.participantId, poll.id]
      );

      if (updateRes.changes !== 1) {
        throw new SubmissionError(
          "ALREADY_SUBMITTED",
          "Your response has already been submitted and locked."
        );
      }
    }

    if (questions.length === 0) {
      throw new SubmissionError("INCOMPLETE", "This poll has no questions yet.");
    }

    const answerMap = new Map<string, SubmissionAnswerInput>();
    for (const ans of params.answers) {
      if (ans.question_id) {
        answerMap.set(ans.question_id, ans);
      }
    }

    for (const q of questions) {
      const ans = answerMap.get(q.id);
      const hasAnswer = hasValidAnswer(q, ans);
      if (q.required && !hasAnswer) {
        throw new SubmissionError(
          "INCOMPLETE",
          `Please answer "${q.title}" before submitting.`
        );
      }
    }

    const storedParticipantId =
      poll.identity_mode === "identified_pin" ? params.participantId : null;

    const submissionId = crypto.randomUUID();
    await tx.execute(
      "INSERT INTO poll_submissions (id, poll_id, participant_id, submitted_at) VALUES (?, ?, ?, ?)",
      [submissionId, poll.id, storedParticipantId, now]
    );

    const insertAnsSql = `INSERT INTO submission_answers (id, submission_id, question_id, option_id, option_ids_json, text_value, rating_value)
       VALUES (?, ?, ?, ?, ?, ?, ?)`;

    for (const q of questions) {
      const ans = answerMap.get(q.id);
      if (!ans || !hasValidAnswer(q, ans)) continue;

      if (q.question_type === "single_choice") {
        const valid = q.options.some((o) => o.id === ans.option_id);
        if (!valid) throw new SubmissionError("INVALID_ANSWER", "Invalid option selected.");
        await tx.execute(insertAnsSql, [
          crypto.randomUUID(),
          submissionId,
          q.id,
          ans.option_id,
          null,
          null,
          null,
        ]);
      } else if (q.question_type === "multiple_choice") {
        const validSet = new Set(q.options.map((o) => o.id));
        const chosen = (ans.option_ids ?? []).filter((id) => validSet.has(id));
        if (chosen.length === 0) continue;
        await tx.execute(insertAnsSql, [
          crypto.randomUUID(),
          submissionId,
          q.id,
          null,
          JSON.stringify(chosen),
          null,
          null,
        ]);
      } else if (q.question_type === "rating") {
        const r = Number(ans.rating_value);
        if (!Number.isFinite(r) || r < 1 || r > 5) {
          throw new SubmissionError("INVALID_ANSWER", "Rating must be between 1 and 5.");
        }
        await tx.execute(insertAnsSql, [
          crypto.randomUUID(),
          submissionId,
          q.id,
          null,
          null,
          null,
          Math.round(r),
        ]);
      } else if (q.question_type === "yes_no") {
        const val = ans.text_value === "Yes" ? "Yes" : "No";
        await tx.execute(insertAnsSql, [
          crypto.randomUUID(),
          submissionId,
          q.id,
          null,
          null,
          val,
          null,
        ]);
      } else {
        const txt = (ans.text_value ?? "").trim();
        if (!txt) continue;
        await tx.execute(insertAnsSql, [
          crypto.randomUUID(),
          submissionId,
          q.id,
          null,
          null,
          txt,
          null,
        ]);
      }
    }

    if (params.participantId) {
      await tx.execute("DELETE FROM voting_sessions WHERE participant_id = ?", [
        params.participantId,
      ]);
    }

    return { submittedAt: now, submissionId };
  });
}

function hasValidAnswer(q: PollQuestion, ans?: SubmissionAnswerInput): boolean {
  if (!ans) return false;
  switch (q.question_type) {
    case "single_choice":
      return Boolean(ans.option_id);
    case "multiple_choice": {
      if (!Array.isArray(ans.option_ids) || ans.option_ids.length === 0) return false;
      if (q.min_selections && ans.option_ids.length < q.min_selections) return false;
      if (q.max_selections && ans.option_ids.length > q.max_selections) return false;
      return true;
    }
    case "rating":
      return typeof ans.rating_value === "number" && ans.rating_value >= 1 && ans.rating_value <= 5;
    case "yes_no":
      return ans.text_value === "Yes" || ans.text_value === "No";
    case "short_text":
    case "long_text":
      return Boolean(ans.text_value && ans.text_value.trim().length > 0);
  }
}

// =============================================================================
// Admin Operations
// =============================================================================

export async function verifyAdminPasscode(
  passcode: string
): Promise<{ id: string; name: string; email: string } | null> {
  const db = await getDb();
  const admins = (await db.queryAll("SELECT id, name, email, passcode_hash FROM admin_users")) as {
    id: string;
    name: string;
    email: string;
    passcode_hash: string;
  }[];

  for (const admin of admins) {
    if (verifyPasscode(passcode, admin.passcode_hash)) {
      return { id: admin.id, name: admin.name, email: admin.email };
    }
  }
  return null;
}

export async function listParticipantsAdmin(pollId: string): Promise<ParticipantAdmin[]> {
  const db = await getDb();
  return (await db.queryAll(
      `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
       FROM participants WHERE poll_id = ? ORDER BY name ASC`
    , [pollId])) as unknown as ParticipantAdmin[];
}

export async function createParticipant(input: {
  poll_id?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  pin?: string;
}): Promise<ParticipantAdmin> {
  const db = await getDb();
  const pollId = input.poll_id || (await getDefaultPoll())?.id;
  if (!pollId) throw new Error("No project found.");
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pin =
    input.pin && /^\d{4,6}$/.test(input.pin.trim())
      ? input.pin.trim()
      : String(crypto.randomInt(1000, 9999));
  const inviteCode = generateInviteCode();

  (await db.execute(
    `INSERT INTO participants (id, poll_id, name, email, phone, passcode_hash, pin_display, invite_code, voting_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?)`
  , [id,
    pollId,
    input.name.trim(),
    input.email?.trim() || null,
    input.phone?.trim() || null,
    hashPasscode(pin),
    pin,
    inviteCode,
    now]));

  return (await db.queryOne(
      `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
       FROM participants WHERE id = ?`
    , [id])) as unknown as ParticipantAdmin;
}

export async function updateParticipant(
  id: string,
  updates: { name?: string; email?: string | null; phone?: string | null; regenerate_pin?: boolean }
): Promise<ParticipantAdmin | null> {
  const db = await getDb();
  const existing = (await db.queryOne("SELECT * FROM participants WHERE id = ?", [id])) as
    | (ParticipantAdmin & { passcode_hash: string })
    | undefined;
  if (!existing) return null;

  let pinDisplay = existing.pin_display;
  let passcodeHash = existing.passcode_hash;
  if (updates.regenerate_pin) {
    pinDisplay = String(crypto.randomInt(1000, 9999));
    passcodeHash = hashPasscode(pinDisplay);
  }

  const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;

  (await db.execute(
    `UPDATE participants SET name = ?, email = ?, phone = ?, pin_display = ?, passcode_hash = ? WHERE id = ?`
  , [nextName,
    updates.email !== undefined ? updates.email?.trim() || null : existing.email,
    updates.phone !== undefined ? updates.phone?.trim() || null : existing.phone ?? null,
    pinDisplay,
    passcodeHash,
    id]));

  if (
    updates.name !== undefined &&
    nextName.toLowerCase() !== existing.name.trim().toLowerCase()
  ) {
    await db.execute(
      `UPDATE question_options
       SET label = ?
       WHERE LOWER(TRIM(label)) = LOWER(TRIM(?))
         AND question_id IN (SELECT id FROM poll_questions WHERE poll_id = ?)`,
      [nextName, existing.name, existing.poll_id]
    );
  }

  return (await db.queryOne(
      `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
       FROM participants WHERE id = ?`
    , [id])) as unknown as ParticipantAdmin;
}

export async function bindParticipantEmailIfEmpty(
  participantId: string,
  rawEmail: string
): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const db = await getDb();
  const normalized = rawEmail.trim().toLowerCase();
  const existing = (await db.queryOne(
    `SELECT id, email FROM participants WHERE id = ?`,
    [participantId]
  )) as { id: string; email: string | null } | undefined;

  if (!existing) {
    return { ok: false, error: "Respondent not found." };
  }

  const currentEmail = existing.email?.trim().toLowerCase();
  if (currentEmail && currentEmail !== normalized) {
    return {
      ok: false,
      error:
        "A different email is already registered for this name. Use that email or enter your PIN.",
    };
  }

  if (!currentEmail) {
    await db.execute(`UPDATE participants SET email = ? WHERE id = ?`, [
      normalized,
      participantId,
    ]);
  }

  return { ok: true, email: normalized };
}

export async function deleteParticipant(id: string): Promise<boolean> {
  const db = await getDb();
  const res = (await db.execute("DELETE FROM participants WHERE id = ?", [id]));
  return res.changes > 0;
}

export async function resetParticipantVote(participantId: string): Promise<boolean> {
  const db = await getDb();
  const existing = (await db.queryOne(
    "SELECT id, poll_id FROM participants WHERE id = ?",
    [participantId]
  )) as { id: string; poll_id: string } | null;
  if (!existing) return false;

  await db.transaction(async (tx) => {
    await tx.execute("DELETE FROM voting_sessions WHERE participant_id = ?", [participantId]);
    await tx.execute(
      "DELETE FROM poll_submissions WHERE poll_id = ? AND participant_id = ?",
      [existing.poll_id, participantId]
    );
    await tx.execute(
      `UPDATE participants
       SET voting_status = 'not_started', started_at = NULL, completed_at = NULL
       WHERE id = ?`,
      [participantId]
    );
  });
  return true;
}

export async function resetAllPollVotes(pollId: string): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.execute("DELETE FROM voting_sessions WHERE poll_id = ?", [pollId]);
    await tx.execute("DELETE FROM poll_submissions WHERE poll_id = ?", [pollId]);
    await tx.execute(
      `UPDATE participants
       SET voting_status = 'not_started', started_at = NULL, completed_at = NULL
       WHERE poll_id = ?`,
      [pollId]
    );
  });
}

export async function createQuestion(input: {
  poll_id: string;
  title: string;
  description?: string;
  question_type?: QuestionType;
  required?: boolean;
  min_selections?: number | null;
  max_selections?: number | null;
  special_instruction?: string | null;
  theme_accent?: string;
}): Promise<PollQuestion> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const maxOrder = (await db.queryOne("SELECT COALESCE(MAX(sort_order), -1) as m FROM poll_questions WHERE poll_id = ?", [input.poll_id])) as { m: number };
  const sortOrder = maxOrder.m + 1;

  (await db.execute(
    `INSERT INTO poll_questions (
      id, poll_id, title, description, question_type, required,
      min_selections, max_selections, special_instruction, theme_accent, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  , [id,
    input.poll_id,
    input.title.trim(),
    input.description?.trim() ?? "",
    input.question_type || "single_choice",
    input.required === false ? 0 : 1,
    input.min_selections ?? null,
    input.max_selections ?? null,
    input.special_instruction?.trim() || null,
    input.theme_accent || "gold",
    sortOrder,
    now]));

  return {
    id,
    poll_id: input.poll_id,
    title: input.title.trim(),
    description: input.description?.trim() ?? "",
    question_type: input.question_type || "single_choice",
    required: input.required !== false,
    min_selections: input.min_selections ?? null,
    max_selections: input.max_selections ?? null,
    special_instruction: input.special_instruction?.trim() || null,
    theme_accent: input.theme_accent || "gold",
    sort_order: sortOrder,
    options: [],
  };
}

export async function reorderQuestions(orderedIds: string[]) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    for (let idx = 0; idx < orderedIds.length; idx++) {
      await tx.execute("UPDATE poll_questions SET sort_order = ? WHERE id = ?", [
        idx,
        orderedIds[idx],
      ]);
    }
  });
}

export async function deleteQuestion(id: string): Promise<boolean> {
  const db = await getDb();
  const res = (await db.execute("DELETE FROM poll_questions WHERE id = ?", [id]));
  return res.changes > 0;
}

export async function addQuestionOption(input: {
  question_id: string;
  label: string;
  description?: string | null;
  avatar_url?: string | null;
}): Promise<QuestionOption> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const maxOrder = (await db.queryOne("SELECT COALESCE(MAX(sort_order), -1) as m FROM question_options WHERE question_id = ?", [input.question_id])) as { m: number };
  const sortOrder = maxOrder.m + 1;

  (await db.execute(
    `INSERT INTO question_options (id, question_id, label, description, avatar_url, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  , [id,
    input.question_id,
    input.label.trim(),
    input.description?.trim() || null,
    input.avatar_url?.trim() || null,
    sortOrder,
    now]));

  return {
    id,
    question_id: input.question_id,
    label: input.label.trim(),
    description: input.description?.trim() || null,
    avatar_url: input.avatar_url?.trim() || null,
    sort_order: sortOrder,
  };
}

export async function deleteQuestionOption(id: string): Promise<boolean> {
  const db = await getDb();
  const res = (await db.execute("DELETE FROM question_options WHERE id = ?", [id]));
  return res.changes > 0;
}

export async function getAdminOverview(pollId?: string | null) {
  const db = await getDb();
  const polls = await listPolls();
  const poll = await getPollByIdOrSlug(pollId) ?? polls[0] ?? null;

  if (!poll) {
    return {
      polls: [],
      poll: null,
      config: null,
      overview: null,
      participants: [],
      questions: [],
    };
  }

  const participants = await listParticipantsAdmin(poll.id);
  const questions = await listQuestionsWithOptions(poll.id);

  // Compute answered count per participant from completed submissions and in-progress drafts
  const sessionDraftRows = (await db.queryAll(
    `SELECT participant_id, draft_answers FROM voting_sessions WHERE poll_id = ?`,
    [poll.id]
  )) as { participant_id: string; draft_answers: string }[];

  const draftCountByParticipant = new Map<string, number>();
  for (const row of sessionDraftRows) {
    try {
      const parsed = JSON.parse(row.draft_answers || "{}") as Record<
        string,
        {
          option_id?: string | null;
          option_ids?: string[] | null;
          text_value?: string | null;
          rating_value?: number | null;
        }
      >;
      let count = 0;
      for (const ans of Object.values(parsed)) {
        if (
          ans?.option_id ||
          (Array.isArray(ans?.option_ids) && ans.option_ids.length > 0) ||
          (typeof ans?.text_value === "string" && ans.text_value.trim().length > 0) ||
          typeof ans?.rating_value === "number"
        ) {
          count += 1;
        }
      }
      draftCountByParticipant.set(row.participant_id, count);
    } catch {
      // ignore malformed draft JSON
    }
  }

  const submittedCountRows = (await db.queryAll(
    `SELECT s.participant_id, COUNT(DISTINCT a.question_id) as cnt
     FROM poll_submissions s
     JOIN submission_answers a ON a.submission_id = s.id
     WHERE s.poll_id = ? AND s.participant_id IS NOT NULL
     GROUP BY s.participant_id`,
    [poll.id]
  )) as { participant_id: string; cnt: number }[];

  const submittedCountByParticipant = new Map<string, number>(
    submittedCountRows.map((r) => [r.participant_id, Number(r.cnt) || 0])
  );

  const enrichedParticipants: ParticipantAdmin[] = participants.map((p) => {
    const answered_count =
      p.voting_status === "completed"
        ? submittedCountByParticipant.get(p.id) ?? questions.length
        : p.voting_status === "in_progress"
          ? draftCountByParticipant.get(p.id) ?? 0
          : 0;
    return {
      ...p,
      answered_count,
      total_questions: questions.length,
    };
  });

  const total = enrichedParticipants.length;
  const completed = enrichedParticipants.filter((p) => p.voting_status === "completed").length;
  const inProgress = enrichedParticipants.filter((p) => p.voting_status === "in_progress").length;
  const notStarted = enrichedParticipants.filter((p) => p.voting_status === "not_started").length;
  const subRow = (await db.queryOne("SELECT COUNT(*) as cnt FROM poll_submissions WHERE poll_id = ?", [poll.id])) as { cnt: number };

  return {
    polls,
    poll,
    config: {
      event_title: poll.title,
      event_subtitle: poll.description,
      status: poll.status,
      ceremony_unlocked: poll.ceremony_unlocked,
      updated_at: poll.updated_at,
    },
    overview: {
      total_participants: total,
      completed_ballots: completed,
      outstanding_ballots: Math.max(0, total - completed),
      in_progress_count: inProgress,
      not_started_count: notStarted,
      completion_percentage: total > 0 ? Math.round((completed / total) * 100) : 0,
      total_submissions: subRow.cnt,
    },
    participants: enrichedParticipants,
    questions,
  };
}

// =============================================================================
// Individual Responses Inspector (Available for identified_pin & anonymous rows)
// =============================================================================

export async function getParticipantSubmission(
  pollId: string,
  participantId: string
): Promise<SubmissionRecord | null> {
  const db = await getDb();
  const sub = (await db.queryOne(
      `SELECT s.id, s.poll_id, s.participant_id, s.submitted_at, p.name as participant_name
       FROM poll_submissions s
       LEFT JOIN participants p ON p.id = s.participant_id
       WHERE s.poll_id = ? AND s.participant_id = ?
       ORDER BY s.submitted_at DESC LIMIT 1`
    , [pollId, participantId])) as
    | {
        id: string;
        poll_id: string;
        participant_id: string | null;
        submitted_at: string;
        participant_name: string | null;
      }
    | undefined;

  if (sub) return await hydrateSubmissionRecord(sub);

  const session = (await db.queryOne(
      `SELECT vs.id, vs.poll_id, vs.participant_id, vs.draft_answers,
              COALESCE(vs.updated_at, vs.created_at) as submitted_at,
              p.name as participant_name
       FROM voting_sessions vs
       JOIN participants p ON p.id = vs.participant_id
       WHERE vs.poll_id = ? AND vs.participant_id = ? AND p.voting_status = 'in_progress'
       LIMIT 1`
    , [pollId, participantId])) as
    | {
        id: string;
        poll_id: string;
        participant_id: string;
        draft_answers: string;
        submitted_at: string;
        participant_name: string;
      }
    | undefined;

  if (!session) return null;
  return await hydrateDraftSessionRecord(session);
}

export async function listAllSubmissions(pollId: string): Promise<SubmissionRecord[]> {
  const db = await getDb();
  const subs = (await db.queryAll(
      `SELECT s.id, s.poll_id, s.participant_id, s.submitted_at, p.name as participant_name
       FROM poll_submissions s
       LEFT JOIN participants p ON p.id = s.participant_id
       WHERE s.poll_id = ?
       ORDER BY s.submitted_at DESC`
    , [pollId])) as {
    id: string;
    poll_id: string;
    participant_id: string | null;
    submitted_at: string;
    participant_name: string | null;
  }[];

  const completed = await Promise.all(subs.map(hydrateSubmissionRecord));

  const poll = await getPollByIdOrSlug(pollId);
  if (poll?.identity_mode === "identified_pin") {
    const drafts = (await db.queryAll(
        `SELECT vs.id, vs.poll_id, vs.participant_id, vs.draft_answers,
                COALESCE(vs.updated_at, vs.created_at) as submitted_at,
                p.name as participant_name
         FROM voting_sessions vs
         JOIN participants p ON p.id = vs.participant_id
         WHERE vs.poll_id = ? AND p.voting_status = 'in_progress'
         ORDER BY COALESCE(vs.updated_at, vs.created_at) DESC`
      , [pollId])) as {
      id: string;
      poll_id: string;
      participant_id: string;
      draft_answers: string;
      submitted_at: string;
      participant_name: string;
    }[];
    const hydratedDrafts = await Promise.all(drafts.map(hydrateDraftSessionRecord));
    return [...hydratedDrafts, ...completed];
  }

  return completed;
}

async function hydrateAnswersFromMap(
  pollId: string,
  byQ: Map<
    string,
    {
      question_id: string;
      option_id: string | null;
      option_ids: string[];
      text_value: string | null;
      rating_value: number | null;
    }
  >
): Promise<IndividualAnswerDetail[]> {
  const questions = await listQuestionsWithOptions(pollId);

  return questions.map((q) => {
    const a = byQ.get(q.id);
    if (!a) {
      return {
        question_id: q.id,
        question_title: q.title,
        question_type: q.question_type,
        display_value: "—",
        option_id: null,
        option_ids: [],
        text_value: null,
        rating_value: null,
      };
    }

    const optMap = new Map(q.options.map((o) => [o.id, o.label]));
    let displayValue = "—";
    if (q.question_type === "single_choice" && a.option_id) {
      displayValue = optMap.get(a.option_id) ?? "Unknown option";
    } else if (q.question_type === "multiple_choice") {
      displayValue = a.option_ids.map((id) => optMap.get(id) ?? id).join(", ") || "—";
    } else if (q.question_type === "rating" && a.rating_value !== null) {
      displayValue = `${a.rating_value} / 5`;
    } else if (a.text_value) {
      displayValue = a.text_value;
    }

    return {
      question_id: q.id,
      question_title: q.title,
      question_type: q.question_type,
      display_value: displayValue,
      option_id: a.option_id,
      option_ids: a.option_ids,
      text_value: a.text_value,
      rating_value: a.rating_value,
    };
  });
}

async function hydrateDraftSessionRecord(session: {
  id: string;
  poll_id: string;
  participant_id: string;
  draft_answers: string;
  submitted_at: string;
  participant_name: string;
}): Promise<SubmissionRecord> {
  let parsed: Record<string, SubmissionAnswerInput> = {};
  try {
    parsed = JSON.parse(session.draft_answers) as Record<string, SubmissionAnswerInput>;
  } catch {
    parsed = {};
  }

  const byQ = new Map<
    string,
    {
      question_id: string;
      option_id: string | null;
      option_ids: string[];
      text_value: string | null;
      rating_value: number | null;
    }
  >();

  for (const [qId, ans] of Object.entries(parsed)) {
    if (!ans) continue;
    byQ.set(qId, {
      question_id: qId,
      option_id: ans.option_id ?? null,
      option_ids: Array.isArray(ans.option_ids) ? ans.option_ids : [],
      text_value: ans.text_value ?? null,
      rating_value: typeof ans.rating_value === "number" ? ans.rating_value : null,
    });
  }

  return {
    id: `draft-${session.id}`,
    poll_id: session.poll_id,
    participant_id: session.participant_id,
    participant_name: session.participant_name,
    submitted_at: session.submitted_at,
    status: "in_progress",
    answers: await hydrateAnswersFromMap(session.poll_id, byQ),
  };
}

async function hydrateSubmissionRecord(sub: {
  id: string;
  poll_id: string;
  participant_id: string | null;
  submitted_at: string;
  participant_name: string | null;
}): Promise<SubmissionRecord> {
  const db = await getDb();
  const rawAnswers = (await db.queryAll("SELECT * FROM submission_answers WHERE submission_id = ?", [sub.id])) as {
    question_id: string;
    option_id: string | null;
    option_ids_json: string | null;
    text_value: string | null;
    rating_value: number | null;
  }[];

  const byQ = new Map(
    rawAnswers.map((a) => {
      let optionIds: string[] = [];
      if (a.option_ids_json) {
        try {
          optionIds = JSON.parse(a.option_ids_json) as string[];
        } catch {
          optionIds = [];
        }
      }
      return [
        a.question_id,
        {
          question_id: a.question_id,
          option_id: a.option_id,
          option_ids: optionIds,
          text_value: a.text_value,
          rating_value: a.rating_value,
        },
      ];
    })
  );

  return {
    id: sub.id,
    poll_id: sub.poll_id,
    participant_id: sub.participant_id,
    participant_name: sub.participant_name,
    submitted_at: sub.submitted_at,
    status: "completed",
    answers: await hydrateAnswersFromMap(sub.poll_id, byQ),
  };
}

// =============================================================================
// Results & Analytics
// =============================================================================

export async function calculatePollResults(
  pollId: string,
  allowWhileOpen = false
): Promise<ResultsPayload> {
  const db = await getDb();
  const poll = await getPollByIdOrSlug(pollId);
  if (!poll) throw new Error("POLL_NOT_FOUND");
  if (poll.status !== "closed" && !allowWhileOpen) {
    throw new Error("RESULTS_LOCKED");
  }

  const { overview } = await getAdminOverview(poll.id);
  const questions = await listQuestionsWithOptions(poll.id);

  const answers = (await db.queryAll(
      `SELECT sa.*, ps.submitted_at, p.name as respondent_name
       FROM submission_answers sa
       JOIN poll_submissions ps ON ps.id = sa.submission_id
       LEFT JOIN participants p ON p.id = ps.participant_id
       WHERE ps.poll_id = ?
       ORDER BY ps.submitted_at DESC`
    , [poll.id])) as {
    submission_id: string;
    question_id: string;
    option_id: string | null;
    option_ids_json: string | null;
    text_value: string | null;
    rating_value: number | null;
    submitted_at: string;
    respondent_name: string | null;
  }[];

  const questionResults: QuestionResult[] = questions.map((q) => {
    const qAnswers = answers.filter((a) => a.question_id === q.id);
    const totalResponses = qAnswers.length;

    if (q.question_type === "single_choice" || q.question_type === "multiple_choice") {
      const isPairMode =
        q.question_type === "multiple_choice" &&
        q.min_selections === 2 &&
        q.max_selections === 2;

      let standings: OptionResult[] = [];
      if (isPairMode) {
        // Tally exact pairs ("Name A & Name B") for Best Duo / Best Couple questions
        const optLabelMap = new Map(q.options.map((o) => [o.id, o.label]));
        const pairCounts = new Map<string, { label: string; votes: number }>();
        for (const a of qAnswers) {
          if (!a.option_ids_json) continue;
          try {
            const ids = (JSON.parse(a.option_ids_json) as string[]).slice(0, 2);
            if (ids.length === 2) {
              const names = ids
                .map((id) => optLabelMap.get(id) ?? id)
                .sort((x, y) => x.localeCompare(y));
              const key = [...ids].sort().join(":");
              const label = `${names[0]} & ${names[1]}`;
              const prev = pairCounts.get(key);
              pairCounts.set(key, { label, votes: (prev?.votes ?? 0) + 1 });
            }
          } catch {
            // ignore
          }
        }
        const totalPairs = Array.from(pairCounts.values()).reduce((s, p) => s + p.votes, 0);
        standings = Array.from(pairCounts.entries())
          .map(([key, p]) => ({
            option_id: key,
            label: p.label,
            description: "Pair",
            avatar_url: null,
            votes: p.votes,
            percentage: totalPairs > 0 ? Math.round((p.votes / totalPairs) * 100) : 0,
          }))
          .sort((a, b) => b.votes - a.votes);
      } else {
        const counts = new Map<string, number>();
        for (const a of qAnswers) {
          if (q.question_type === "single_choice" && a.option_id) {
            counts.set(a.option_id, (counts.get(a.option_id) ?? 0) + 1);
          } else if (q.question_type === "multiple_choice" && a.option_ids_json) {
            try {
              const ids = JSON.parse(a.option_ids_json) as string[];
              for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
            } catch {
              // ignore
            }
          }
        }

        const raw: OptionResult[] = q.options.map((o) => ({
          option_id: o.id,
          label: o.label,
          description: o.description,
          avatar_url: o.avatar_url,
          votes: counts.get(o.id) ?? 0,
          percentage: 0,
        }));
        const totalVotes = raw.reduce((s, r) => s + r.votes, 0);
        standings = raw
          .map((r) => ({
            ...r,
            percentage: totalVotes > 0 ? Math.round((r.votes / totalVotes) * 100) : 0,
          }))
          .sort((a, b) => b.votes - a.votes);
      }

      const topVotes = standings[0]?.votes ?? 0;
      const winners = topVotes > 0 ? standings.filter((s) => s.votes === topVotes) : [];
      const isTie = winners.length > 1;
      const runnerUp =
        !isTie && standings.length > 1 && standings[1].votes > 0 ? standings[1] : null;

      return {
        question_id: q.id,
        title: q.title,
        description: q.description,
        question_type: q.question_type,
        theme_accent: q.theme_accent,
        sort_order: q.sort_order,
        total_responses: totalResponses,
        is_tie: isTie,
        winners,
        runner_up: runnerUp,
        standings,
        text_responses: [],
        average_rating: null,
      };
    }

    if (q.question_type === "yes_no") {
      const yesCount = qAnswers.filter((a) => a.text_value === "Yes").length;
      const noCount = qAnswers.filter((a) => a.text_value === "No").length;
      const standings: OptionResult[] = [
        {
          option_id: "yes",
          label: "Yes",
          description: null,
          avatar_url: null,
          votes: yesCount,
          percentage: totalResponses > 0 ? Math.round((yesCount / totalResponses) * 100) : 0,
        },
        {
          option_id: "no",
          label: "No",
          description: null,
          avatar_url: null,
          votes: noCount,
          percentage: totalResponses > 0 ? Math.round((noCount / totalResponses) * 100) : 0,
        },
      ].sort((a, b) => b.votes - a.votes);
      const top = standings[0]?.votes ?? 0;
      const winners = top > 0 ? standings.filter((s) => s.votes === top) : [];
      return {
        question_id: q.id,
        title: q.title,
        description: q.description,
        question_type: q.question_type,
        theme_accent: q.theme_accent,
        sort_order: q.sort_order,
        total_responses: totalResponses,
        is_tie: winners.length > 1,
        winners,
        runner_up: winners.length === 1 && standings[1].votes > 0 ? standings[1] : null,
        standings,
        text_responses: [],
        average_rating: null,
      };
    }

    if (q.question_type === "rating") {
      const ratings = qAnswers
        .map((a) => a.rating_value)
        .filter((v): v is number => typeof v === "number");
      const avg =
        ratings.length > 0
          ? Math.round((ratings.reduce((s, v) => s + v, 0) / ratings.length) * 10) / 10
          : null;
      const standings: OptionResult[] = [5, 4, 3, 2, 1].map((star) => {
        const count = ratings.filter((r) => r === star).length;
        return {
          option_id: String(star),
          label: `${star} Star${star > 1 ? "s" : ""}`,
          description: null,
          avatar_url: null,
          votes: count,
          percentage: ratings.length > 0 ? Math.round((count / ratings.length) * 100) : 0,
        };
      });
      return {
        question_id: q.id,
        title: q.title,
        description: q.description,
        question_type: q.question_type,
        theme_accent: q.theme_accent,
        sort_order: q.sort_order,
        total_responses: totalResponses,
        is_tie: false,
        winners: [],
        runner_up: null,
        standings,
        text_responses: [],
        average_rating: avg,
      };
    }

    // short_text | long_text
    const textResponses = qAnswers
      .filter((a) => a.text_value && a.text_value.trim())
      .map((a) => ({
        submission_id: a.submission_id,
        respondent: a.respondent_name ?? "Anonymous",
        text: a.text_value!.trim(),
        submitted_at: a.submitted_at,
      }));

    return {
      question_id: q.id,
      title: q.title,
      description: q.description,
      question_type: q.question_type,
      theme_accent: q.theme_accent,
      sort_order: q.sort_order,
      total_responses: totalResponses,
      is_tie: false,
      winners: [],
      runner_up: null,
      standings: [],
      text_responses: textResponses,
      average_rating: null,
    };
  });

  // Compute wrapped stats
  const choiceQs = questionResults.filter(
    (q) =>
      (q.question_type === "single_choice" || q.question_type === "multiple_choice") &&
      q.total_responses > 0 &&
      q.standings.length >= 2
  );

  let closestResult: PollWrappedStats["closest_result"] = null;
  let mostCompetitive: PollWrappedStats["most_competitive_question"] = null;
  let mostUnanimous: PollWrappedStats["most_unanimous_question"] = null;

  for (const q of choiceQs) {
    const first = q.standings[0];
    const second = q.standings[1];
    const margin = first.votes - second.votes;
    if (!mostCompetitive || margin < mostCompetitive.margin) {
      mostCompetitive = { title: q.title, margin, total_votes: q.total_responses };
      closestResult = {
        title: q.title,
        winner_votes: first.votes,
        runner_up_votes: second.votes,
      };
    }
    if (!mostUnanimous || first.percentage > mostUnanimous.percentage) {
      mostUnanimous = {
        title: q.title,
        winner_name: first.label,
        percentage: first.percentage,
      };
    }
  }

  const safeOverview = overview ?? {
    total_participants: 0,
    completed_ballots: 0,
    outstanding_ballots: 0,
    in_progress_count: 0,
    not_started_count: 0,
    completion_percentage: 0,
    total_submissions: 0,
  };

  // Compute Top 5 MVPs (persons/options voted most across all choice questions, with per-question breakdown)
  const mvpTally = new Map<
    string,
    {
      name: string;
      votes: number;
      byQuestion: Map<string, { question_id: string; question_title: string; votes: number }>;
    }
  >();

  const recordMvpVote = (label: string, qId: string, qTitle: string) => {
    const clean = label.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const prev = mvpTally.get(key) ?? {
      name: clean,
      votes: 0,
      byQuestion: new Map(),
    };
    prev.votes += 1;
    const qEntry = prev.byQuestion.get(qId) ?? {
      question_id: qId,
      question_title: qTitle,
      votes: 0,
    };
    qEntry.votes += 1;
    prev.byQuestion.set(qId, qEntry);
    mvpTally.set(key, prev);
  };

  for (const q of questions) {
    if (q.question_type !== "single_choice" && q.question_type !== "multiple_choice") continue;
    const optById = new Map(q.options.map((o) => [o.id, o.label]));
    const qAnswers = answers.filter((a) => a.question_id === q.id);
    for (const a of qAnswers) {
      if (q.question_type === "single_choice" && a.option_id) {
        const label = optById.get(a.option_id);
        if (label) recordMvpVote(label, q.id, q.title);
      } else if (q.question_type === "multiple_choice" && a.option_ids_json) {
        try {
          const ids = JSON.parse(a.option_ids_json) as string[];
          for (const id of ids) {
            const label = optById.get(id);
            if (label) recordMvpVote(label, q.id, q.title);
          }
        } catch {
          // ignore
        }
      }
    }
  }

  const topMvps = Array.from(mvpTally.values())
    .sort((a, b) => b.votes - a.votes)
    .slice(0, 5)
    .map((entry) => ({
      name: entry.name,
      votes: entry.votes,
      breakdown: Array.from(entry.byQuestion.values()).sort((a, b) => b.votes - a.votes),
    }));
  const mvpTop = topMvps[0] ?? null;

  const wrappedStats: PollWrappedStats = {
    total_participants: safeOverview.total_participants,
    total_submissions: safeOverview.total_submissions,
    total_questions: questions.length,
    total_answers_cast: answers.length,
    participation_percentage: safeOverview.completion_percentage,
    most_nominated_member: mvpTop ? { name: mvpTop.name, nominations: mvpTop.votes } : null,
    top_mvps: topMvps,
    most_competitive_question: mostCompetitive,
    closest_result: closestResult,
    most_unanimous_question: mostUnanimous,
  };

  return {
    poll,
    overview: safeOverview,
    wrapped_stats: wrappedStats,
    questions: questionResults,
  };
}

// =============================================================================
// Compatibility Wrappers for AI Agent
// =============================================================================

export async function updateVotingConfig(updates: {
  event_title?: string;
  event_subtitle?: string;
  status?: PollStatus;
  ceremony_unlocked?: boolean;
}) {
  const defaultPoll = await getDefaultPoll();
  if (!defaultPoll) return null;
  return await updatePoll(defaultPoll.id, {
    title: updates.event_title,
    description: updates.event_subtitle,
    status: updates.status,
    ceremony_unlocked: updates.ceremony_unlocked,
  });
}

export async function listCategoriesWithNominees() {
  const defaultPoll = await getDefaultPoll();
  if (!defaultPoll) return [];
  const qs = await listQuestionsWithOptions(defaultPoll.id);
  return qs.map((q) => ({
    ...q,
    nominees: q.options.map((o) => ({
      id: o.id,
      category_id: q.id,
      name: o.label,
      tagline: o.description,
      avatar_url: o.avatar_url,
      sort_order: o.sort_order,
    })),
  }));
}

export async function createCategory(input: {
  title: string;
  description: string;
  theme_accent?: string;
}) {
  const defaultPoll = await getDefaultPoll();
  if (!defaultPoll) throw new Error("No project found.");
  const q = await createQuestion({
    poll_id: defaultPoll.id,
    title: input.title,
    description: input.description,
    question_type: "single_choice",
    theme_accent: input.theme_accent,
  });
  return { ...q, nominees: [] };
}

export async function updateCategory(
  id: string,
  updates: { title?: string; description?: string; theme_accent?: string }
) {
  const db = await getDb();
  const existing = (await db.queryOne("SELECT * FROM poll_questions WHERE id = ?", [id])) as
    | { title: string; description: string; theme_accent: string }
    | undefined;
  if (!existing) return null;
  (await db.execute(
    "UPDATE poll_questions SET title = ?, description = ?, theme_accent = ? WHERE id = ?"
  , [updates.title ?? existing.title,
    updates.description ?? existing.description,
    updates.theme_accent ?? existing.theme_accent,
    id]));
  return true;
}

export const deleteCategory = deleteQuestion;
export const reorderCategories = reorderQuestions;

export async function addNominee(input: {
  category_id: string;
  name: string;
  tagline?: string | null;
  avatar_url?: string | null;
}) {
  const opt = await addQuestionOption({
    question_id: input.category_id,
    label: input.name,
    description: input.tagline,
    avatar_url: input.avatar_url,
  });
  return { ...opt, name: opt.label };
}

export const deleteNominee = deleteQuestionOption;

export async function calculateResults(allowWhileOpen = false) {
  const defaultPoll = await getDefaultPoll();
  if (!defaultPoll) throw new Error("No project found.");
  const res = await calculatePollResults(defaultPoll.id, allowWhileOpen);
  return {
    ...res,
    categories: res.questions.map((q) => ({
      ...q,
      category_id: q.question_id,
      total_votes: q.total_responses,
      winners: q.winners.map((w) => ({ ...w, name: w.label })),
    })),
  };
}

export async function updateQuestion(
  id: string,
  updates: {
    title?: string;
    description?: string;
    question_type?: QuestionType;
    required?: boolean;
    min_selections?: number | null;
    max_selections?: number | null;
    special_instruction?: string | null;
  }
) {
  const db = await getDb();
  const existing = (await db.queryOne("SELECT * FROM poll_questions WHERE id = ?", [id])) as
    | {
        title: string;
        description: string;
        question_type: QuestionType;
        required: number;
        min_selections: number | null;
        max_selections: number | null;
        special_instruction: string | null;
      }
    | undefined;
  if (!existing) return null;

  (await db.execute(
    `UPDATE poll_questions
     SET title = ?, description = ?, question_type = ?, required = ?,
         min_selections = ?, max_selections = ?, special_instruction = ?
     WHERE id = ?`
  , [updates.title !== undefined ? updates.title.trim() : existing.title,
    updates.description !== undefined ? updates.description.trim() : existing.description,
    updates.question_type !== undefined ? updates.question_type : existing.question_type,
    updates.required !== undefined ? (updates.required ? 1 : 0) : existing.required,
    updates.min_selections !== undefined ? updates.min_selections : existing.min_selections,
    updates.max_selections !== undefined ? updates.max_selections : existing.max_selections,
    updates.special_instruction !== undefined
      ? updates.special_instruction?.trim() || null
      : existing.special_instruction,
    id]));
  return true;
}
