import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "studio.sqlite");

const SCHEMA_VERSION = 4;

const globalForDb = globalThis as unknown as {
  __ffStudioDb?: DatabaseSync;
  __ffStudioSchemaVersion?: number;
};

function getRawDb(): DatabaseSync {
  if (!globalForDb.__ffStudioDb) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    globalForDb.__ffStudioDb = db;
  }
  if (globalForDb.__ffStudioSchemaVersion !== SCHEMA_VERSION) {
    initializeSchemaAndSeed(globalForDb.__ffStudioDb);
    globalForDb.__ffStudioSchemaVersion = SCHEMA_VERSION;
  }
  return globalForDb.__ffStudioDb;
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `poll-${crypto.randomBytes(2).toString("hex")}`;
}

function initializeSchemaAndSeed(db: DatabaseSync) {
  db.exec(`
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

  // Safe schema migrations for existing SQLite files
  const pCols = db.prepare("PRAGMA table_info(polls)").all() as { name: string }[];
  const pColNames = new Set(pCols.map((c) => c.name));
  if (!pColNames.has("ceremony_config")) {
    db.exec("ALTER TABLE polls ADD COLUMN ceremony_config TEXT;");
  }

  const qCols = db.prepare("PRAGMA table_info(poll_questions)").all() as { name: string }[];
  const qColNames = new Set(qCols.map((c) => c.name));
  if (!qColNames.has("min_selections")) {
    db.exec("ALTER TABLE poll_questions ADD COLUMN min_selections INTEGER;");
  }
  if (!qColNames.has("max_selections")) {
    db.exec("ALTER TABLE poll_questions ADD COLUMN max_selections INTEGER;");
  }
  if (!qColNames.has("special_instruction")) {
    db.exec("ALTER TABLE poll_questions ADD COLUMN special_instruction TEXT;");
  }

  const vsCols = db.prepare("PRAGMA table_info(voting_sessions)").all() as { name: string }[];
  const vsColNames = new Set(vsCols.map((c) => c.name));
  if (!vsColNames.has("current_question_index")) {
    db.exec("ALTER TABLE voting_sessions ADD COLUMN current_question_index INTEGER NOT NULL DEFAULT 0;");
  }
  if (!vsColNames.has("updated_at")) {
    db.exec("ALTER TABLE voting_sessions ADD COLUMN updated_at TEXT;");
  }
  const partCols = db.prepare("PRAGMA table_info(participants)").all() as { name: string }[];
  if (!new Set(partCols.map((c) => c.name)).has("phone")) {
    db.exec("ALTER TABLE participants ADD COLUMN phone TEXT;");
  }

  const now = new Date().toISOString();

  const adminRow = db.prepare("SELECT id FROM admin_users LIMIT 1").get();
  if (!adminRow) {
    const defaultAdminPin = process.env.ADMIN_PASSCODE || "2026";
    db.prepare(
      `INSERT INTO admin_users (id, email, name, passcode_hash, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      "admin@studio.local",
      "Workspace Organizer",
      hashPasscode(defaultAdminPin),
      now
    );
  }

  const pollCount = db.prepare("SELECT COUNT(*) as cnt FROM polls").get() as { cnt: number };
  if (pollCount.cnt === 0) {
    const poll1Id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO polls (
        id, slug, title, description, welcome_headline,
        completion_headline, completion_message, status,
        identity_mode, ceremony_unlocked, allow_multiple_anonymous, show_live_results,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', 'identified_pin', 0, 0, 0, ?, ?)`
    ).run(
      poll1Id,
      "annual-awards-2026",
      "Annual Community Awards 2026",
      "Celebrate the people who shaped our year. Cast your votes and share open feedback.",
      "It's your time to weigh in.",
      "Response recorded.",
      "Your submission has been saved. Thank you for taking part.",
      now,
      now
    );

    const members = [
      { name: "Grace Adebayo", pin: "1024", code: "GRACE26" },
      { name: "David Okafor", pin: "2048", code: "DAVID26" },
      { name: "Sarah Mensah", pin: "3072", code: "SARAH26" },
      { name: "Daniel Boateng", pin: "4096", code: "DANIE26" },
      { name: "Ruth Ndlovu", pin: "5120", code: "RUTH26" },
      { name: "Samuel Kamau", pin: "6144", code: "SAMUE26" },
      { name: "Esther Mukunzi", pin: "7168", code: "ESTHE26" },
      { name: "Joshua Eze", pin: "8192", code: "JOSHU26" },
    ];
    const insertMember = db.prepare(
      `INSERT INTO participants (id, poll_id, name, email, passcode_hash, pin_display, invite_code, voting_status, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, 'not_started', ?)`
    );
    for (const m of members) {
      insertMember.run(crypto.randomUUID(), poll1Id, m.name, hashPasscode(m.pin), m.pin, m.code, now);
    }

    const insertQ = db.prepare(
      `INSERT INTO poll_questions (id, poll_id, title, description, question_type, required, theme_accent, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertOpt = db.prepare(
      `INSERT INTO question_options (id, question_id, label, description, avatar_url, sort_order, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`
    );

    const q1 = crypto.randomUUID();
    insertQ.run(
      q1,
      poll1Id,
      "Always Fashionably Late",
      "For the person who genuinely believes arriving 30 minutes late is right on schedule.",
      "single_choice",
      1,
      "gold",
      0,
      now
    );
    ["Daniel Boateng", "Joshua Eze", "Sarah Mensah"].forEach((name, idx) => {
      insertOpt.run(crypto.randomUUID(), q1, name, "Nominee", idx, now);
    });

    const q2 = crypto.randomUUID();
    insertQ.run(
      q2,
      poll1Id,
      "Most Reliable Teammate",
      "The first person you message when you need help getting things over the finish line.",
      "single_choice",
      1,
      "purple",
      1,
      now
    );
    ["Ruth Ndlovu", "Esther Mukunzi", "Grace Adebayo", "Samuel Kamau"].forEach((name, idx) => {
      insertOpt.run(crypto.randomUUID(), q2, name, "Nominee", idx, now);
    });

    const q3 = crypto.randomUUID();
    insertQ.run(
      q3,
      poll1Id,
      "Which moments stood out most this year?",
      "Select all that apply.",
      "multiple_choice",
      1,
      "emerald",
      2,
      now
    );
    ["Weekly Sessions", "Community Dinners", "Annual Retreat", "Service Projects"].forEach(
      (label, idx) => {
        insertOpt.run(crypto.randomUUID(), q3, label, null, idx, now);
      }
    );

    const q4 = crypto.randomUUID();
    insertQ.run(
      q4,
      poll1Id,
      "How would you rate our year overall?",
      "1 = Needs work, 5 = Unforgettable.",
      "rating",
      1,
      "amber",
      3,
      now
    );

    const q5 = crypto.randomUUID();
    insertQ.run(
      q5,
      poll1Id,
      "Share a highlight or shoutout",
      "Open-ended response — tell us what you appreciated or want to see next year.",
      "long_text",
      0,
      "cyan",
      4,
      now
    );

    // Seed a second poll (Full Anonymous Pulse)
    const poll2Id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO polls (
        id, slug, title, description, welcome_headline,
        completion_headline, completion_message, status,
        identity_mode, ceremony_unlocked, allow_multiple_anonymous, show_live_results,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', 'full_anonymous', 0, 1, 1, ?, ?)`
    ).run(
      poll2Id,
      "open-feedback-pulse",
      "Open Feedback & Pulse Survey",
      "Completely anonymous quick pulse check. No login or PIN required.",
      "Share your candid feedback.",
      "Thank you for your feedback.",
      "Your anonymous response has been recorded.",
      now,
      now
    );

    const p2q1 = crypto.randomUUID();
    insertQ.run(
      p2q1,
      poll2Id,
      "Do you feel heard and supported in this group?",
      "Quick pulse check.",
      "yes_no",
      1,
      "gold",
      0,
      now
    );
    const p2q2 = crypto.randomUUID();
    insertQ.run(
      p2q2,
      poll2Id,
      "One thing we should start, stop, or continue?",
      "Open-ended anonymous feedback.",
      "long_text",
      1,
      "purple",
      1,
      now
    );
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

export function listPolls(): Poll[] {
  const db = getRawDb();
  const rows = db
    .prepare("SELECT * FROM polls ORDER BY created_at ASC")
    .all() as Record<string, unknown>[];
  return rows.map(mapPollRow);
}

export function getDefaultPoll(): Poll {
  const polls = listPolls();
  return polls[0];
}

export function getPollByIdOrSlug(idOrSlug?: string | null): Poll | null {
  const db = getRawDb();
  if (!idOrSlug) return getDefaultPoll();
  const row = db
    .prepare("SELECT * FROM polls WHERE id = ? OR slug = ? LIMIT 1")
    .get(idOrSlug, idOrSlug) as Record<string, unknown> | undefined;
  return row ? mapPollRow(row) : null;
}

export function createPoll(input: {
  title: string;
  description?: string;
  identity_mode?: IdentityMode;
  welcome_headline?: string;
}): Poll {
  const db = getRawDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  let slug = slugify(input.title);
  const existing = db.prepare("SELECT id FROM polls WHERE slug = ?").get(slug);
  if (existing) {
    slug = `${slug}-${crypto.randomBytes(2).toString("hex")}`;
  }

  db.prepare(
    `INSERT INTO polls (
      id, slug, title, description, welcome_headline,
      completion_headline, completion_message, status,
      identity_mode, ceremony_unlocked, allow_multiple_anonymous, show_live_results,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, 0, ?, 0, ?, ?)`
  ).run(
    id,
    slug,
    input.title.trim(),
    input.description?.trim() || "Share your responses below.",
    input.welcome_headline?.trim() || "It's your time to weigh in.",
    "Response recorded.",
    "Your submission has been saved. Thank you for participating.",
    input.identity_mode || "identified_pin",
    input.identity_mode === "full_anonymous" ? 1 : 0,
    now,
    now
  );

  return getPollByIdOrSlug(id)!;
}

export function updatePoll(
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
): Poll | null {
  const db = getRawDb();
  const current = getPollByIdOrSlug(pollId);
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

  db.prepare(
    `UPDATE polls SET
      title = ?, description = ?, welcome_headline = ?,
      completion_headline = ?, completion_message = ?,
      status = ?, identity_mode = ?,
      ceremony_unlocked = ?, allow_multiple_anonymous = ?, show_live_results = ?,
      ceremony_config = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    updates.title ?? current.title,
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
    current.id
  );

  return getPollByIdOrSlug(current.id);
}

export function deletePoll(pollId: string): boolean {
  const db = getRawDb();
  const count = db.prepare("SELECT COUNT(*) as cnt FROM polls").get() as { cnt: number };
  if (count.cnt <= 1) return false;
  const res = db.prepare("DELETE FROM polls WHERE id = ?").run(pollId);
  return res.changes > 0;
}

// =============================================================================
// Participants & Auth
// =============================================================================

export function listParticipantsPublic(pollId: string): ParticipantPublic[] {
  const db = getRawDb();
  return db
    .prepare(
      "SELECT id, name, voting_status FROM participants WHERE poll_id = ? ORDER BY name ASC"
    )
    .all(pollId) as unknown as ParticipantPublic[];
}

export function getParticipantByInviteCode(
  code: string
): { id: string; poll_id: string; name: string; voting_status: string } | null {
  const db = getRawDb();
  const row = db
    .prepare(
      "SELECT id, poll_id, name, voting_status FROM participants WHERE UPPER(invite_code) = UPPER(?)"
    )
    .get(code.trim()) as
    | { id: string; poll_id: string; name: string; voting_status: string }
    | undefined;
  return row ?? null;
}

export function getParticipantAuthRecord(participantId: string) {
  const db = getRawDb();
  return db
    .prepare("SELECT id, poll_id, name, passcode_hash, voting_status FROM participants WHERE id = ?")
    .get(participantId) as
    | { id: string; poll_id: string; name: string; passcode_hash: string; voting_status: string }
    | undefined;
}

export function getParticipantPublicById(participantId: string): (ParticipantPublic & { poll_id: string }) | null {
  const db = getRawDb();
  const row = db
    .prepare("SELECT id, poll_id, name, voting_status FROM participants WHERE id = ?")
    .get(participantId) as (ParticipantPublic & { poll_id: string }) | undefined;
  return row ?? null;
}

export function startOrResumeVotingSession(
  pollId: string,
  participantId: string
): Record<string, SubmissionAnswerInput> {
  const db = getRawDb();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString();

  db.prepare(
    `UPDATE participants
     SET voting_status = CASE WHEN voting_status = 'not_started' THEN 'in_progress' ELSE voting_status END,
         started_at = COALESCE(started_at, ?)
     WHERE id = ? AND voting_status <> 'completed'`
  ).run(now, participantId);

  const existing = db
    .prepare("SELECT draft_answers FROM voting_sessions WHERE participant_id = ?")
    .get(participantId) as { draft_answers: string } | undefined;

  if (existing) {
    try {
      return JSON.parse(existing.draft_answers) as Record<string, SubmissionAnswerInput>;
    } catch {
      return {};
    }
  }

  db.prepare(
    `INSERT INTO voting_sessions (id, poll_id, participant_id, draft_answers, current_question_index, updated_at, expires_at, created_at)
     VALUES (?, ?, ?, '{}', 0, ?, ?, ?)`
  ).run(crypto.randomUUID(), pollId, participantId, now, expiresAt, now);

  return {};
}

export function getVotingSessionProgress(participantId: string): {
  currentQuestionIndex: number;
} {
  const db = getRawDb();
  const row = db
    .prepare("SELECT current_question_index FROM voting_sessions WHERE participant_id = ?")
    .get(participantId) as { current_question_index: number } | undefined;
  return { currentQuestionIndex: row?.current_question_index ?? 0 };
}

export function saveDraftAnswers(
  participantId: string,
  draft: Record<string, SubmissionAnswerInput>,
  currentQuestionIndex?: number
) {
  const db = getRawDb();
  const participant = getParticipantPublicById(participantId);
  if (!participant || participant.voting_status === "completed") return;
  const now = new Date().toISOString();
  if (typeof currentQuestionIndex === "number" && Number.isFinite(currentQuestionIndex)) {
    db.prepare(
      "UPDATE voting_sessions SET draft_answers = ?, current_question_index = ?, updated_at = ? WHERE participant_id = ?"
    ).run(JSON.stringify(draft), Math.max(0, Math.floor(currentQuestionIndex)), now, participantId);
  } else {
    db.prepare(
      "UPDATE voting_sessions SET draft_answers = ?, updated_at = ? WHERE participant_id = ?"
    ).run(JSON.stringify(draft), now, participantId);
  }
}

// =============================================================================
// Questions & Options
// =============================================================================

export function listQuestionsWithOptions(pollId: string): PollQuestion[] {
  const db = getRawDb();
  const questions = db
    .prepare(
      `SELECT id, poll_id, title, description, question_type, required,
              min_selections, max_selections, special_instruction, theme_accent, sort_order
       FROM poll_questions WHERE poll_id = ? ORDER BY sort_order ASC, created_at ASC`
    )
    .all(pollId) as unknown as (Omit<PollQuestion, "options" | "required"> & {
    required: number;
  })[];

  const options = db
    .prepare(
      `SELECT o.id, o.question_id, o.label, o.description, o.avatar_url, o.sort_order
       FROM question_options o
       JOIN poll_questions q ON q.id = o.question_id
       WHERE q.poll_id = ?
       ORDER BY o.sort_order ASC, o.created_at ASC`
    )
    .all(pollId) as unknown as QuestionOption[];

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

export function submitPollResponse(params: {
  pollId: string;
  participantId: string | null;
  answers: SubmissionAnswerInput[];
}): { submittedAt: string; submissionId: string } {
  const db = getRawDb();
  const now = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE;");
  try {
    const pollRow = db
      .prepare("SELECT * FROM polls WHERE id = ?")
      .get(params.pollId) as Record<string, unknown> | undefined;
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
      const updateRes = db
        .prepare(
          `UPDATE participants
           SET voting_status = 'completed',
               completed_at = ?
           WHERE id = ? AND poll_id = ? AND voting_status <> 'completed'`
        )
        .run(now, params.participantId, poll.id);

      if (updateRes.changes !== 1) {
        throw new SubmissionError(
          "ALREADY_SUBMITTED",
          "Your response has already been submitted and locked."
        );
      }
    }

    const questions = listQuestionsWithOptions(poll.id);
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

    // Store participant_id ONLY when identity_mode === 'identified_pin'
    const storedParticipantId =
      poll.identity_mode === "identified_pin" ? params.participantId : null;

    const submissionId = crypto.randomUUID();
    db.prepare(
      "INSERT INTO poll_submissions (id, poll_id, participant_id, submitted_at) VALUES (?, ?, ?, ?)"
    ).run(submissionId, poll.id, storedParticipantId, now);

    const insertAns = db.prepare(
      `INSERT INTO submission_answers (id, submission_id, question_id, option_id, option_ids_json, text_value, rating_value)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    for (const q of questions) {
      const ans = answerMap.get(q.id);
      if (!ans || !hasValidAnswer(q, ans)) continue;

      if (q.question_type === "single_choice") {
        const valid = q.options.some((o) => o.id === ans.option_id);
        if (!valid) throw new SubmissionError("INVALID_ANSWER", "Invalid option selected.");
        insertAns.run(crypto.randomUUID(), submissionId, q.id, ans.option_id, null, null, null);
      } else if (q.question_type === "multiple_choice") {
        const validSet = new Set(q.options.map((o) => o.id));
        const chosen = (ans.option_ids ?? []).filter((id) => validSet.has(id));
        if (chosen.length === 0) continue;
        insertAns.run(
          crypto.randomUUID(),
          submissionId,
          q.id,
          null,
          JSON.stringify(chosen),
          null,
          null
        );
      } else if (q.question_type === "rating") {
        const r = Number(ans.rating_value);
        if (!Number.isFinite(r) || r < 1 || r > 5) {
          throw new SubmissionError("INVALID_ANSWER", "Rating must be between 1 and 5.");
        }
        insertAns.run(crypto.randomUUID(), submissionId, q.id, null, null, null, Math.round(r));
      } else if (q.question_type === "yes_no") {
        const val = ans.text_value === "Yes" ? "Yes" : "No";
        insertAns.run(crypto.randomUUID(), submissionId, q.id, null, null, val, null);
      } else {
        const txt = (ans.text_value ?? "").trim();
        if (!txt) continue;
        insertAns.run(crypto.randomUUID(), submissionId, q.id, null, null, txt, null);
      }
    }

    if (params.participantId) {
      db.prepare("DELETE FROM voting_sessions WHERE participant_id = ?").run(
        params.participantId
      );
    }

    db.exec("COMMIT;");
    return { submittedAt: now, submissionId };
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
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

export function verifyAdminPasscode(passcode: string): { id: string; name: string; email: string } | null {
  const db = getRawDb();
  const admins = db.prepare("SELECT id, name, email, passcode_hash FROM admin_users").all() as {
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

export function listParticipantsAdmin(pollId: string): ParticipantAdmin[] {
  const db = getRawDb();
  return db
    .prepare(
      `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
       FROM participants WHERE poll_id = ? ORDER BY name ASC`
    )
    .all(pollId) as unknown as ParticipantAdmin[];
}

export function createParticipant(input: {
  poll_id?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  pin?: string;
}): ParticipantAdmin {
  const db = getRawDb();
  const pollId = input.poll_id || getDefaultPoll().id;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pin =
    input.pin && /^\d{4,6}$/.test(input.pin.trim())
      ? input.pin.trim()
      : String(crypto.randomInt(1000, 9999));
  const inviteCode = generateInviteCode();

  db.prepare(
    `INSERT INTO participants (id, poll_id, name, email, phone, passcode_hash, pin_display, invite_code, voting_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?)`
  ).run(
    id,
    pollId,
    input.name.trim(),
    input.email?.trim() || null,
    input.phone?.trim() || null,
    hashPasscode(pin),
    pin,
    inviteCode,
    now
  );

  return db
    .prepare(
      `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
       FROM participants WHERE id = ?`
    )
    .get(id) as unknown as ParticipantAdmin;
}

export function updateParticipant(
  id: string,
  updates: { name?: string; email?: string | null; phone?: string | null; regenerate_pin?: boolean }
): ParticipantAdmin | null {
  const db = getRawDb();
  const existing = db.prepare("SELECT * FROM participants WHERE id = ?").get(id) as
    | (ParticipantAdmin & { passcode_hash: string })
    | undefined;
  if (!existing) return null;

  let pinDisplay = existing.pin_display;
  let passcodeHash = existing.passcode_hash;
  if (updates.regenerate_pin) {
    pinDisplay = String(crypto.randomInt(1000, 9999));
    passcodeHash = hashPasscode(pinDisplay);
  }

  db.prepare(
    `UPDATE participants SET name = ?, email = ?, phone = ?, pin_display = ?, passcode_hash = ? WHERE id = ?`
  ).run(
    updates.name !== undefined ? updates.name.trim() : existing.name,
    updates.email !== undefined ? updates.email?.trim() || null : existing.email,
    updates.phone !== undefined ? updates.phone?.trim() || null : existing.phone ?? null,
    pinDisplay,
    passcodeHash,
    id
  );

  return db
    .prepare(
      `SELECT id, poll_id, name, email, phone, invite_code, pin_display, voting_status, started_at, completed_at, created_at
       FROM participants WHERE id = ?`
    )
    .get(id) as unknown as ParticipantAdmin;
}

export function deleteParticipant(id: string): boolean {
  const db = getRawDb();
  const res = db.prepare("DELETE FROM participants WHERE id = ?").run(id);
  return res.changes > 0;
}

export function createQuestion(input: {
  poll_id: string;
  title: string;
  description?: string;
  question_type?: QuestionType;
  required?: boolean;
  min_selections?: number | null;
  max_selections?: number | null;
  special_instruction?: string | null;
  theme_accent?: string;
}): PollQuestion {
  const db = getRawDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const maxOrder = db
    .prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM poll_questions WHERE poll_id = ?")
    .get(input.poll_id) as { m: number };
  const sortOrder = maxOrder.m + 1;

  db.prepare(
    `INSERT INTO poll_questions (
      id, poll_id, title, description, question_type, required,
      min_selections, max_selections, special_instruction, theme_accent, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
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
    now
  );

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

export function reorderQuestions(orderedIds: string[]) {
  const db = getRawDb();
  const stmt = db.prepare("UPDATE poll_questions SET sort_order = ? WHERE id = ?");
  db.exec("BEGIN IMMEDIATE;");
  try {
    orderedIds.forEach((id, idx) => stmt.run(idx, id));
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}

export function deleteQuestion(id: string): boolean {
  const db = getRawDb();
  const res = db.prepare("DELETE FROM poll_questions WHERE id = ?").run(id);
  return res.changes > 0;
}

export function addQuestionOption(input: {
  question_id: string;
  label: string;
  description?: string | null;
  avatar_url?: string | null;
}): QuestionOption {
  const db = getRawDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const maxOrder = db
    .prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM question_options WHERE question_id = ?")
    .get(input.question_id) as { m: number };
  const sortOrder = maxOrder.m + 1;

  db.prepare(
    `INSERT INTO question_options (id, question_id, label, description, avatar_url, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.question_id,
    input.label.trim(),
    input.description?.trim() || null,
    input.avatar_url?.trim() || null,
    sortOrder,
    now
  );

  return {
    id,
    question_id: input.question_id,
    label: input.label.trim(),
    description: input.description?.trim() || null,
    avatar_url: input.avatar_url?.trim() || null,
    sort_order: sortOrder,
  };
}

export function deleteQuestionOption(id: string): boolean {
  const db = getRawDb();
  const res = db.prepare("DELETE FROM question_options WHERE id = ?").run(id);
  return res.changes > 0;
}

export function getAdminOverview(pollId?: string | null) {
  const db = getRawDb();
  const polls = listPolls();
  const poll = getPollByIdOrSlug(pollId) ?? polls[0];
  const participants = listParticipantsAdmin(poll.id);
  const questions = listQuestionsWithOptions(poll.id);

  const total = participants.length;
  const completed = participants.filter((p) => p.voting_status === "completed").length;
  const inProgress = participants.filter((p) => p.voting_status === "in_progress").length;
  const notStarted = participants.filter((p) => p.voting_status === "not_started").length;
  const subRow = db
    .prepare("SELECT COUNT(*) as cnt FROM poll_submissions WHERE poll_id = ?")
    .get(poll.id) as { cnt: number };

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
    participants,
    questions,
  };
}

// =============================================================================
// Individual Responses Inspector (Available for identified_pin & anonymous rows)
// =============================================================================

export function getParticipantSubmission(
  pollId: string,
  participantId: string
): SubmissionRecord | null {
  const db = getRawDb();
  const sub = db
    .prepare(
      `SELECT s.id, s.poll_id, s.participant_id, s.submitted_at, p.name as participant_name
       FROM poll_submissions s
       LEFT JOIN participants p ON p.id = s.participant_id
       WHERE s.poll_id = ? AND s.participant_id = ?
       ORDER BY s.submitted_at DESC LIMIT 1`
    )
    .get(pollId, participantId) as
    | {
        id: string;
        poll_id: string;
        participant_id: string | null;
        submitted_at: string;
        participant_name: string | null;
      }
    | undefined;

  if (sub) return hydrateSubmissionRecord(sub);

  const session = db
    .prepare(
      `SELECT vs.id, vs.poll_id, vs.participant_id, vs.draft_answers,
              COALESCE(vs.updated_at, vs.created_at) as submitted_at,
              p.name as participant_name
       FROM voting_sessions vs
       JOIN participants p ON p.id = vs.participant_id
       WHERE vs.poll_id = ? AND vs.participant_id = ? AND p.voting_status = 'in_progress'
       LIMIT 1`
    )
    .get(pollId, participantId) as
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
  return hydrateDraftSessionRecord(session);
}

export function listAllSubmissions(pollId: string): SubmissionRecord[] {
  const db = getRawDb();
  const subs = db
    .prepare(
      `SELECT s.id, s.poll_id, s.participant_id, s.submitted_at, p.name as participant_name
       FROM poll_submissions s
       LEFT JOIN participants p ON p.id = s.participant_id
       WHERE s.poll_id = ?
       ORDER BY s.submitted_at DESC`
    )
    .all(pollId) as {
    id: string;
    poll_id: string;
    participant_id: string | null;
    submitted_at: string;
    participant_name: string | null;
  }[];

  const completed = subs.map(hydrateSubmissionRecord);

  const poll = getPollByIdOrSlug(pollId);
  if (poll?.identity_mode === "identified_pin") {
    const drafts = db
      .prepare(
        `SELECT vs.id, vs.poll_id, vs.participant_id, vs.draft_answers,
                COALESCE(vs.updated_at, vs.created_at) as submitted_at,
                p.name as participant_name
         FROM voting_sessions vs
         JOIN participants p ON p.id = vs.participant_id
         WHERE vs.poll_id = ? AND p.voting_status = 'in_progress'
         ORDER BY COALESCE(vs.updated_at, vs.created_at) DESC`
      )
      .all(pollId) as {
      id: string;
      poll_id: string;
      participant_id: string;
      draft_answers: string;
      submitted_at: string;
      participant_name: string;
    }[];
    return [...drafts.map(hydrateDraftSessionRecord), ...completed];
  }

  return completed;
}

function hydrateAnswersFromMap(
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
): IndividualAnswerDetail[] {
  const questions = listQuestionsWithOptions(pollId);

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

function hydrateDraftSessionRecord(session: {
  id: string;
  poll_id: string;
  participant_id: string;
  draft_answers: string;
  submitted_at: string;
  participant_name: string;
}): SubmissionRecord {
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
    answers: hydrateAnswersFromMap(session.poll_id, byQ),
  };
}

function hydrateSubmissionRecord(sub: {
  id: string;
  poll_id: string;
  participant_id: string | null;
  submitted_at: string;
  participant_name: string | null;
}): SubmissionRecord {
  const db = getRawDb();
  const rawAnswers = db
    .prepare("SELECT * FROM submission_answers WHERE submission_id = ?")
    .all(sub.id) as {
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
    answers: hydrateAnswersFromMap(sub.poll_id, byQ),
  };
}

// =============================================================================
// Results & Analytics
// =============================================================================

export function calculatePollResults(
  pollId: string,
  allowWhileOpen = false
): ResultsPayload {
  const db = getRawDb();
  const poll = getPollByIdOrSlug(pollId);
  if (!poll) throw new Error("POLL_NOT_FOUND");
  if (poll.status !== "closed" && !allowWhileOpen) {
    throw new Error("RESULTS_LOCKED");
  }

  const { overview } = getAdminOverview(poll.id);
  const questions = listQuestionsWithOptions(poll.id);

  const answers = db
    .prepare(
      `SELECT sa.*, ps.submitted_at, p.name as respondent_name
       FROM submission_answers sa
       JOIN poll_submissions ps ON ps.id = sa.submission_id
       LEFT JOIN participants p ON p.id = ps.participant_id
       WHERE ps.poll_id = ?
       ORDER BY ps.submitted_at DESC`
    )
    .all(poll.id) as {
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

  const wrappedStats: PollWrappedStats = {
    total_participants: overview.total_participants,
    total_submissions: overview.total_submissions,
    total_questions: questions.length,
    total_answers_cast: answers.length,
    participation_percentage: overview.completion_percentage,
    most_nominated_member: null,
    most_competitive_question: mostCompetitive,
    closest_result: closestResult,
    most_unanimous_question: mostUnanimous,
  };

  return {
    poll,
    overview,
    wrapped_stats: wrappedStats,
    questions: questionResults,
  };
}

// =============================================================================
// Compatibility Wrappers for AI Agent
// =============================================================================

export function updateVotingConfig(updates: {
  event_title?: string;
  event_subtitle?: string;
  status?: PollStatus;
  ceremony_unlocked?: boolean;
}) {
  return updatePoll(getDefaultPoll().id, {
    title: updates.event_title,
    description: updates.event_subtitle,
    status: updates.status,
    ceremony_unlocked: updates.ceremony_unlocked,
  });
}

export function listCategoriesWithNominees() {
  return listQuestionsWithOptions(getDefaultPoll().id).map((q) => ({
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

export function createCategory(input: {
  title: string;
  description: string;
  theme_accent?: string;
}) {
  const q = createQuestion({
    poll_id: getDefaultPoll().id,
    title: input.title,
    description: input.description,
    question_type: "single_choice",
    theme_accent: input.theme_accent,
  });
  return { ...q, nominees: [] };
}

export function updateCategory(
  id: string,
  updates: { title?: string; description?: string; theme_accent?: string }
) {
  const db = getRawDb();
  const existing = db.prepare("SELECT * FROM poll_questions WHERE id = ?").get(id) as
    | { title: string; description: string; theme_accent: string }
    | undefined;
  if (!existing) return null;
  db.prepare(
    "UPDATE poll_questions SET title = ?, description = ?, theme_accent = ? WHERE id = ?"
  ).run(
    updates.title ?? existing.title,
    updates.description ?? existing.description,
    updates.theme_accent ?? existing.theme_accent,
    id
  );
  return true;
}

export const deleteCategory = deleteQuestion;
export const reorderCategories = reorderQuestions;

export function addNominee(input: {
  category_id: string;
  name: string;
  tagline?: string | null;
  avatar_url?: string | null;
}) {
  const opt = addQuestionOption({
    question_id: input.category_id,
    label: input.name,
    description: input.tagline,
    avatar_url: input.avatar_url,
  });
  return { ...opt, name: opt.label };
}

export const deleteNominee = deleteQuestionOption;

export function calculateResults(allowWhileOpen = false) {
  const res = calculatePollResults(getDefaultPoll().id, allowWhileOpen);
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

export function updateQuestion(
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
  const db = getRawDb();
  const existing = db.prepare("SELECT * FROM poll_questions WHERE id = ?").get(id) as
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

  db.prepare(
    `UPDATE poll_questions
     SET title = ?, description = ?, question_type = ?, required = ?,
         min_selections = ?, max_selections = ?, special_instruction = ?
     WHERE id = ?`
  ).run(
    updates.title !== undefined ? updates.title.trim() : existing.title,
    updates.description !== undefined ? updates.description.trim() : existing.description,
    updates.question_type !== undefined ? updates.question_type : existing.question_type,
    updates.required !== undefined ? (updates.required ? 1 : 0) : existing.required,
    updates.min_selections !== undefined ? updates.min_selections : existing.min_selections,
    updates.max_selections !== undefined ? updates.max_selections : existing.max_selections,
    updates.special_instruction !== undefined
      ? updates.special_instruction?.trim() || null
      : existing.special_instruction,
    id
  );
  return true;
}
