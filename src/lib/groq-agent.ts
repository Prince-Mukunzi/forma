import fs from "node:fs";
import path from "node:path";
import {
  addQuestionOption,
  calculatePollResults,
  createParticipant,
  createPoll,
  createQuestion,
  deleteParticipant,
  deletePoll,
  deleteQuestion,
  deleteQuestionOption,
  getAdminOverview,
  getDefaultPoll,
  listAllSubmissions,
  listPolls,
  listQuestionsWithOptions,
  reorderQuestions,
  updateParticipant,
  updatePoll,
  updateQuestion,
} from "./db";
import { broadcastAdminUpdate } from "./events";
import type { IdentityMode, PollStatus, QuestionType } from "./types";

export interface GroqModelOption {
  id: string;
  label: string;
  description: string;
}

export const GROQ_MODELS: GroqModelOption[] = [
  {
    id: "openai/gpt-oss-120b",
    label: "GPT-OSS 120B",
    description: "Best for ideation + multi-step tool calling",
  },
  {
    id: "openai/gpt-oss-20b",
    label: "GPT-OSS 20B",
    description: "Fast & lightweight for quick edits",
  },
  {
    id: "qwen/qwen3.8-27b",
    label: "Qwen 3.8 27B",
    description: "Strong reasoning & structured writing",
  },
  {
    id: "llama-3.3-70b-versatile",
    label: "Llama 3.3 70B",
    description: "Versatile general-purpose model",
  },
];

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

export function getServerGroqApiKey(): string | undefined {
  const fromEnv = process.env.GROQ_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  // Fallback: read .env.local directly so adding a key works without restarting `next dev`
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (!fs.existsSync(envPath)) return undefined;
    const raw = fs.readFileSync(envPath, "utf8");
    const match = raw.match(/^\s*GROQ_API_KEY\s*=\s*(.+)\s*$/m);
    if (!match) return undefined;
    const cleaned = match[1].trim().replace(/^["']|["']$/g, "");
    return cleaned || undefined;
  } catch {
    return undefined;
  }
}

export async function fetchAvailableGroqModels(apiKey: string): Promise<GroqModelOption[]> {
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });
    if (!res.ok) return GROQ_MODELS;
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    const chatIds = (data.data ?? [])
      .map((m) => m.id)
      .filter(
        (id) =>
          !id.includes("whisper") &&
          !id.includes("guard") &&
          !id.includes("orpheus")
      );
    if (chatIds.length === 0) return GROQ_MODELS;

    const known = new Map(GROQ_MODELS.map((m) => [m.id, m]));
    return chatIds.map(
      (id) =>
        known.get(id) ?? {
          id,
          label: id,
          description: "Available on your Groq account",
        }
    );
  } catch {
    return GROQ_MODELS;
  }
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AgentActionLog {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

interface GroqToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

interface GroqMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

const VALID_THEMES = new Set(["gold", "purple", "emerald", "rose", "amber", "cyan"]);
const VALID_QUESTION_TYPES = new Set<QuestionType>([
  "single_choice",
  "multiple_choice",
  "short_text",
  "long_text",
  "rating",
  "yes_no",
]);

const GROQ_TOOLS: GroqToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "get_app_state",
      description:
        "Inspect all polls and the active poll's details: title, description, status, identity_mode, participation overview, all questions with their options and IDs, and respondents.",
      parameters: {
        type: "object",
        properties: {
          poll_id: {
            type: ["string", "null"],
            description: "Optional poll ID to inspect. Defaults to the currently selected poll.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_results_summary",
      description:
        "Get poll/award results and analytics for the active poll (or specified poll_id).",
      parameters: {
        type: "object",
        properties: {
          poll_id: { type: ["string", "null"], description: "Optional poll ID" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_submissions",
      description:
        "Inspect individual submitted responses for the active poll (or specified poll_id).",
      parameters: {
        type: "object",
        properties: {
          poll_id: { type: ["string", "null"], description: "Optional poll ID" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_poll",
      description: "Create a brand new poll, survey, or awards form.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Poll title" },
          description: { type: ["string", "null"], description: "Short description" },
          welcome_headline: { type: ["string", "null"], description: "Welcome headline shown to respondents" },
          identity_mode: {
            type: ["string", "null"],
            enum: ["identified_pin", "hybrid_unlinked", "full_anonymous", null],
          },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_poll_settings",
      description:
        "Update any setting of a poll: title, description, welcome_headline, completion_headline, completion_message, status ('open' or 'closed'), identity_mode, ceremony_unlocked, allow_multiple_anonymous, or show_live_results.",
      parameters: {
        type: "object",
        properties: {
          poll_id: { type: ["string", "null"], description: "Optional poll ID; defaults to active poll" },
          title: { type: ["string", "null"] },
          description: { type: ["string", "null"] },
          welcome_headline: { type: ["string", "null"] },
          completion_headline: { type: ["string", "null"] },
          completion_message: { type: ["string", "null"] },
          status: { type: ["string", "null"], enum: ["open", "closed", null] },
          identity_mode: {
            type: ["string", "null"],
            enum: ["identified_pin", "hybrid_unlinked", "full_anonymous", null],
          },
          ceremony_unlocked: { type: ["boolean", "null"] },
          allow_multiple_anonymous: { type: ["boolean", "null"] },
          show_live_results: { type: ["boolean", "null"] },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_poll",
      description: "Delete an entire poll by poll_id (cannot delete if it is the only poll).",
      parameters: {
        type: "object",
        properties: {
          poll_id: { type: "string", description: "ID of the poll to delete" },
        },
        required: ["poll_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_questions",
      description:
        "Add ONE OR MULTIPLE questions/award categories to the active poll in a single call. Always use this when adding multiple questions at once.",
      parameters: {
        type: "object",
        properties: {
          poll_id: { type: ["string", "null"], description: "Optional poll ID; defaults to active poll" },
          questions: {
            type: "array",
            description: "List of questions to create",
            items: {
              type: "object",
              properties: {
                title: { type: "string", description: "Question or award category title" },
                description: { type: ["string", "null"], description: "Helpful prompt or award description" },
                question_type: {
                  type: ["string", "null"],
                  enum: [
                    "single_choice",
                    "multiple_choice",
                    "short_text",
                    "long_text",
                    "rating",
                    "yes_no",
                    null,
                  ],
                },
                required: { type: ["boolean", "null"], description: "Defaults to true" },
                theme_accent: {
                  type: ["string", "null"],
                  enum: ["gold", "purple", "emerald", "rose", "amber", "cyan", null],
                },
                options: {
                  type: ["array", "null"],
                  items: {
                    type: "object",
                    properties: {
                      label: { type: "string" },
                      description: { type: ["string", "null"] },
                    },
                    required: ["label"],
                  },
                },
              },
              required: ["title"],
            },
          },
        },
        required: ["questions"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_question",
      description:
        "Update an existing question's title, description, question_type, required flag, or theme_accent.",
      parameters: {
        type: "object",
        properties: {
          question_id: { type: "string", description: "ID of the question to update" },
          title: { type: ["string", "null"] },
          description: { type: ["string", "null"] },
          question_type: {
            type: ["string", "null"],
            enum: [
              "single_choice",
              "multiple_choice",
              "short_text",
              "long_text",
              "rating",
              "yes_no",
              null,
            ],
          },
          required: { type: ["boolean", "null"] },
          theme_accent: {
            type: ["string", "null"],
            enum: ["gold", "purple", "emerald", "rose", "amber", "cyan", null],
          },
        },
        required: ["question_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_question",
      description: "Delete one or multiple questions and their options.",
      parameters: {
        type: "object",
        properties: {
          question_id: { type: ["string", "null"], description: "Single question ID to delete" },
          question_ids: {
            type: ["array", "null"],
            items: { type: "string" },
            description: "Multiple question IDs to delete at once",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "reorder_questions",
      description:
        "Reorder questions by passing the complete array of question IDs in the desired order.",
      parameters: {
        type: "object",
        properties: {
          ordered_ids: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["ordered_ids"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_options",
      description: "Add one or multiple options/nominees to an existing question in a single call.",
      parameters: {
        type: "object",
        properties: {
          question_id: { type: "string", description: "Target question ID" },
          options: {
            type: "array",
            items: {
              type: "object",
              properties: {
                label: { type: "string", description: "Option or nominee name" },
                description: { type: ["string", "null"], description: "Optional tagline" },
              },
              required: ["label"],
            },
          },
        },
        required: ["question_id", "options"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_option",
      description: "Remove an option/nominee by option_id.",
      parameters: {
        type: "object",
        properties: {
          option_id: { type: "string", description: "Option ID to delete" },
        },
        required: ["option_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_participants",
      description:
        "Add ONE OR MULTIPLE respondents/participants to the active poll in a single call. Automatically generates invite codes and PINs.",
      parameters: {
        type: "object",
        properties: {
          poll_id: { type: ["string", "null"], description: "Optional poll ID; defaults to active poll" },
          participants: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "Respondent's name" },
                email: { type: ["string", "null"], description: "Optional email" },
                pin: { type: ["string", "null"], description: "Optional 4-6 digit PIN" },
              },
              required: ["name"],
            },
          },
        },
        required: ["participants"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_participant",
      description: "Update a respondent's name, email, or regenerate their PIN.",
      parameters: {
        type: "object",
        properties: {
          participant_id: { type: "string", description: "Participant ID" },
          name: { type: ["string", "null"] },
          email: { type: ["string", "null"] },
          regenerate_pin: { type: ["boolean", "null"] },
        },
        required: ["participant_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_participant",
      description: "Remove one or multiple respondents from the roster.",
      parameters: {
        type: "object",
        properties: {
          participant_id: { type: ["string", "null"], description: "Single participant ID" },
          participant_ids: {
            type: ["array", "null"],
            items: { type: "string" },
            description: "Multiple participant IDs to remove at once",
          },
        },
      },
    },
  },
];

async function executeTool(
  name: string,
  rawArgs: Record<string, unknown>,
  defaultPollId: string
): Promise<{ result: unknown; ok: boolean; mutated: boolean; summary: string }> {
  const resolvePollId = () =>
    typeof rawArgs.poll_id === "string" && rawArgs.poll_id.trim()
      ? rawArgs.poll_id.trim()
      : defaultPollId;

  try {
    switch (name) {
      case "get_app_state": {
        const targetPollId = resolvePollId();
        const { poll, overview, participants } = await getAdminOverview(targetPollId);
        if (!poll) {
          return {
            ok: true,
            mutated: false,
            summary: "No projects created yet.",
            result: { all_polls: [], active_poll: null, overview: null, questions: [] },
          };
        }
        const questions = await listQuestionsWithOptions(poll.id);
        const allPolls = await listPolls();
        return {
          ok: true,
          mutated: false,
          summary: `Loaded "${poll.title}" (${questions.length} questions, ${participants.length} respondents)`,
          result: {
            all_polls: allPolls.map((p) => ({
              id: p.id,
              title: p.title,
              status: p.status,
              identity_mode: p.identity_mode,
            })),
            active_poll: {
              id: poll.id,
              title: poll.title,
              description: poll.description,
              status: poll.status,
              identity_mode: poll.identity_mode,
              ceremony_unlocked: poll.ceremony_unlocked,
              show_live_results: poll.show_live_results,
            },
            overview,
            questions: questions.map((q) => ({
              id: q.id,
              title: q.title,
              question_type: q.question_type,
              required: q.required,
              options: q.options.map((o) => ({
                id: o.id,
                label: o.label,
              })),
            })),
            participants_total: participants.length,
            participants: participants.slice(0, 30).map((p) => ({
              id: p.id,
              name: p.name,
              voting_status: p.voting_status,
            })),
          },
        };
      }

      case "get_results_summary": {
        const targetPollId = resolvePollId();
        const results = await calculatePollResults(targetPollId, true);
        return {
          ok: true,
          mutated: false,
          summary: `Fetched results for "${results.poll.title}"`,
          result: {
            overview: results.overview,
            questions: results.questions.map((q) => ({
              title: q.title,
              question_type: q.question_type,
              total_responses: q.total_responses,
              is_tie: q.is_tie,
              winners: q.winners.map((w) => ({
                label: w.label,
                votes: w.votes,
                percentage: w.percentage,
              })),
              average_rating: q.average_rating,
            })),
          },
        };
      }

      case "list_submissions": {
        const targetPollId = resolvePollId();
        const submissions = await listAllSubmissions(targetPollId);
        return {
          ok: true,
          mutated: false,
          summary: `Loaded ${submissions.length} submissions`,
          result: {
            count: submissions.length,
            submissions: submissions.slice(0, 10).map((s) => ({
              id: s.id,
              participant_name: s.participant_name,
              submitted_at: s.submitted_at,
              answers: s.answers.map((a) => ({
                question: a.question_title,
                value: a.display_value,
              })),
            })),
          },
        };
      }

      case "create_poll": {
        const title = typeof rawArgs.title === "string" ? rawArgs.title.trim() : "";
        if (!title) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing poll title",
            result: { error: "title is required." },
          };
        }
        const identityMode =
          rawArgs.identity_mode === "identified_pin" ||
          rawArgs.identity_mode === "hybrid_unlinked" ||
          rawArgs.identity_mode === "full_anonymous"
            ? (rawArgs.identity_mode as IdentityMode)
            : "identified_pin";
        const poll = await createPoll({
          title,
          description: typeof rawArgs.description === "string" ? rawArgs.description : undefined,
          welcome_headline:
            typeof rawArgs.welcome_headline === "string" ? rawArgs.welcome_headline : undefined,
          identity_mode: identityMode,
        });
        broadcastAdminUpdate("poll_created");
        return {
          ok: true,
          mutated: true,
          summary: `Created poll "${poll.title}"`,
          result: poll,
        };
      }

      case "update_poll_settings": {
        const targetPollId = resolvePollId();
        const updates: Parameters<typeof updatePoll>[1] = {};
        if (typeof rawArgs.title === "string" && rawArgs.title.trim()) {
          updates.title = rawArgs.title.trim();
        }
        if (typeof rawArgs.description === "string") {
          updates.description = rawArgs.description.trim();
        }
        if (typeof rawArgs.welcome_headline === "string" && rawArgs.welcome_headline.trim()) {
          updates.welcome_headline = rawArgs.welcome_headline.trim();
        }
        if (typeof rawArgs.completion_headline === "string" && rawArgs.completion_headline.trim()) {
          updates.completion_headline = rawArgs.completion_headline.trim();
        }
        if (typeof rawArgs.completion_message === "string" && rawArgs.completion_message.trim()) {
          updates.completion_message = rawArgs.completion_message.trim();
        }
        if (rawArgs.status === "open" || rawArgs.status === "closed") {
          updates.status = rawArgs.status as PollStatus;
        }
        if (
          rawArgs.identity_mode === "identified_pin" ||
          rawArgs.identity_mode === "hybrid_unlinked" ||
          rawArgs.identity_mode === "full_anonymous"
        ) {
          updates.identity_mode = rawArgs.identity_mode as IdentityMode;
        }
        if (typeof rawArgs.ceremony_unlocked === "boolean") {
          updates.ceremony_unlocked = rawArgs.ceremony_unlocked;
        }
        if (typeof rawArgs.allow_multiple_anonymous === "boolean") {
          updates.allow_multiple_anonymous = rawArgs.allow_multiple_anonymous;
        }
        if (typeof rawArgs.show_live_results === "boolean") {
          updates.show_live_results = rawArgs.show_live_results;
        }

        const updated = await updatePoll(targetPollId, updates);
        if (!updated) {
          return {
            ok: false,
            mutated: false,
            summary: `Poll ${targetPollId} not found`,
            result: { error: "Poll not found." },
          };
        }
        broadcastAdminUpdate("poll_updated");
        return {
          ok: true,
          mutated: true,
          summary: `Updated "${updated.title}" (${Object.keys(updates).join(", ") || "no fields"})`,
          result: updated,
        };
      }

      case "delete_poll": {
        const targetPollId = typeof rawArgs.poll_id === "string" ? rawArgs.poll_id.trim() : "";
        if (!targetPollId) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing poll_id",
            result: { error: "poll_id is required." },
          };
        }
        const deleted = await deletePoll(targetPollId);
        if (!deleted) {
          return {
            ok: false,
            mutated: false,
            summary: "Could not delete poll (cannot delete the only poll)",
            result: { error: "Cannot delete this poll (either not found or it is the only poll)." },
          };
        }
        broadcastAdminUpdate("poll_deleted");
        return {
          ok: true,
          mutated: true,
          summary: `Deleted poll ${targetPollId}`,
          result: { deleted: true, poll_id: targetPollId },
        };
      }

      case "create_questions": {
        const targetPollId = resolvePollId();
        const rawList = Array.isArray(rawArgs.questions) ? rawArgs.questions : [];
        if (rawList.length === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "No questions provided",
            result: { error: "questions array must not be empty." },
          };
        }
        const createdQuestions = [];
        for (const qItem of rawList) {
          if (!qItem || typeof qItem !== "object") continue;
          const qObj = qItem as Record<string, unknown>;
          const title = typeof qObj.title === "string" ? qObj.title.trim() : "";
          if (!title) continue;
          const description = typeof qObj.description === "string" ? qObj.description.trim() : "";
          const questionType =
            typeof qObj.question_type === "string" &&
            VALID_QUESTION_TYPES.has(qObj.question_type as QuestionType)
              ? (qObj.question_type as QuestionType)
              : "single_choice";
          const theme =
            typeof qObj.theme_accent === "string" && VALID_THEMES.has(qObj.theme_accent)
              ? qObj.theme_accent
              : "gold";
          const required = typeof qObj.required === "boolean" ? qObj.required : true;

          const question = await createQuestion({
            poll_id: targetPollId,
            title,
            description,
            question_type: questionType,
            required,
            theme_accent: theme,
          });

          const rawOptions = Array.isArray(qObj.options) ? qObj.options : [];
          const addedOptions = [];
          for (const opt of rawOptions) {
            if (opt && typeof opt === "object" && typeof (opt as { label?: unknown }).label === "string") {
              const label = (opt as { label: string }).label.trim();
              const optDesc =
                typeof (opt as { description?: unknown }).description === "string"
                  ? (opt as { description: string }).description.trim()
                  : null;
              if (label) {
                addedOptions.push(
                  await addQuestionOption({
                    question_id: question.id,
                    label,
                    description: optDesc,
                  })
                );
              }
            }
          }
          createdQuestions.push({ ...question, options: addedOptions });
        }
        broadcastAdminUpdate("question_created");
        return {
          ok: true,
          mutated: true,
          summary: `Created ${createdQuestions.length} question${createdQuestions.length === 1 ? "" : "s"}`,
          result: createdQuestions,
        };
      }

      case "update_question": {
        const questionId = typeof rawArgs.question_id === "string" ? rawArgs.question_id.trim() : "";
        if (!questionId) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing question_id",
            result: { error: "question_id is required." },
          };
        }
        const updates: Parameters<typeof updateQuestion>[1] = {};
        if (typeof rawArgs.title === "string" && rawArgs.title.trim()) {
          updates.title = rawArgs.title.trim();
        }
        if (typeof rawArgs.description === "string") {
          updates.description = rawArgs.description.trim();
        }
        if (
          typeof rawArgs.question_type === "string" &&
          VALID_QUESTION_TYPES.has(rawArgs.question_type as QuestionType)
        ) {
          updates.question_type = rawArgs.question_type as QuestionType;
        }
        if (typeof rawArgs.required === "boolean") {
          updates.required = rawArgs.required;
        }

        const updated = await updateQuestion(questionId, updates);
        if (!updated) {
          return {
            ok: false,
            mutated: false,
            summary: `Question ${questionId} not found`,
            result: { error: "Question not found." },
          };
        }
        broadcastAdminUpdate("question_updated");
        return {
          ok: true,
          mutated: true,
          summary: `Updated question ${updates.title || questionId}`,
          result: { updated: true, question_id: questionId, ...updates },
        };
      }

      case "delete_question": {
        const ids: string[] = [];
        if (typeof rawArgs.question_id === "string" && rawArgs.question_id.trim()) {
          ids.push(rawArgs.question_id.trim());
        }
        if (Array.isArray(rawArgs.question_ids)) {
          for (const id of rawArgs.question_ids) {
            if (typeof id === "string" && id.trim()) ids.push(id.trim());
          }
        }
        if (ids.length === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing question_id or question_ids",
            result: { error: "question_id or question_ids is required." },
          };
        }
        let deletedCount = 0;
        for (const id of ids) {
          if (await deleteQuestion(id)) deletedCount++;
        }
        if (deletedCount === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "No matching questions found",
            result: { error: "Question(s) not found." },
          };
        }
        broadcastAdminUpdate("question_deleted");
        return {
          ok: true,
          mutated: true,
          summary: `Deleted ${deletedCount} question${deletedCount === 1 ? "" : "s"}`,
          result: { deleted: deletedCount },
        };
      }

      case "reorder_questions": {
        const orderedIds = Array.isArray(rawArgs.ordered_ids)
          ? rawArgs.ordered_ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          : [];
        if (orderedIds.length === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "Empty ordered_ids list",
            result: { error: "ordered_ids must be a non-empty array of question IDs." },
          };
        }
        await reorderQuestions(orderedIds);
        broadcastAdminUpdate("questions_reordered");
        return {
          ok: true,
          mutated: true,
          summary: `Reordered ${orderedIds.length} questions`,
          result: { reordered: true, count: orderedIds.length },
        };
      }

      case "add_options": {
        const questionId = typeof rawArgs.question_id === "string" ? rawArgs.question_id.trim() : "";
        const rawOpts = Array.isArray(rawArgs.options) ? rawArgs.options : [];
        if (!questionId || rawOpts.length === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing question_id or options",
            result: { error: "question_id and non-empty options are required." },
          };
        }
        const created = [];
        for (const item of rawOpts) {
          if (item && typeof item === "object" && typeof (item as { label?: unknown }).label === "string") {
            const label = (item as { label: string }).label.trim();
            const description =
              typeof (item as { description?: unknown }).description === "string"
                ? (item as { description: string }).description.trim()
                : null;
            if (label) {
              created.push(await addQuestionOption({ question_id: questionId, label, description }));
            }
          }
        }
        broadcastAdminUpdate("option_created");
        return {
          ok: true,
          mutated: true,
          summary: `Added ${created.length} option${created.length === 1 ? "" : "s"}`,
          result: created,
        };
      }

      case "delete_option": {
        const optionId = typeof rawArgs.option_id === "string" ? rawArgs.option_id.trim() : "";
        if (!optionId) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing option_id",
            result: { error: "option_id is required." },
          };
        }
        const deleted = await deleteQuestionOption(optionId);
        if (!deleted) {
          return {
            ok: false,
            mutated: false,
            summary: `Option ${optionId} not found`,
            result: { error: "Option not found." },
          };
        }
        broadcastAdminUpdate("option_deleted");
        return {
          ok: true,
          mutated: true,
          summary: `Deleted option ${optionId}`,
          result: { deleted: true, option_id: optionId },
        };
      }

      case "create_participants": {
        const targetPollId = resolvePollId();
        const rawList = Array.isArray(rawArgs.participants) ? rawArgs.participants : [];
        if (rawList.length === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "No respondents provided",
            result: { error: "participants array must not be empty." },
          };
        }
        const created = [];
        for (const item of rawList) {
          if (!item || typeof item !== "object") continue;
          const pObj = item as Record<string, unknown>;
          const name = typeof pObj.name === "string" ? pObj.name.trim() : "";
          if (!name) continue;
          const email = typeof pObj.email === "string" ? pObj.email.trim() || null : null;
          const pin = typeof pObj.pin === "string" ? pObj.pin.trim() : undefined;
          const participant = await createParticipant({ poll_id: targetPollId, name, email, pin });
          created.push({
            id: participant.id,
            name: participant.name,
            invite_code: participant.invite_code,
            pin_display: participant.pin_display,
          });
        }
        broadcastAdminUpdate("participant_created");
        return {
          ok: true,
          mutated: true,
          summary: `Added ${created.length} respondent${created.length === 1 ? "" : "s"}`,
          result: created,
        };
      }

      case "update_participant": {
        const participantId =
          typeof rawArgs.participant_id === "string" ? rawArgs.participant_id.trim() : "";
        if (!participantId) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing participant_id",
            result: { error: "participant_id is required." },
          };
        }
        const updated = await updateParticipant(participantId, {
          name: typeof rawArgs.name === "string" ? rawArgs.name : undefined,
          email: typeof rawArgs.email === "string" ? rawArgs.email : undefined,
          regenerate_pin:
            typeof rawArgs.regenerate_pin === "boolean" ? rawArgs.regenerate_pin : undefined,
        });
        if (!updated) {
          return {
            ok: false,
            mutated: false,
            summary: `Participant ${participantId} not found`,
            result: { error: "Participant not found." },
          };
        }
        broadcastAdminUpdate("participant_updated");
        return {
          ok: true,
          mutated: true,
          summary: `Updated respondent "${updated.name}"`,
          result: updated,
        };
      }

      case "delete_participant": {
        const ids: string[] = [];
        if (typeof rawArgs.participant_id === "string" && rawArgs.participant_id.trim()) {
          ids.push(rawArgs.participant_id.trim());
        }
        if (Array.isArray(rawArgs.participant_ids)) {
          for (const id of rawArgs.participant_ids) {
            if (typeof id === "string" && id.trim()) ids.push(id.trim());
          }
        }
        if (ids.length === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "Missing participant_id or participant_ids",
            result: { error: "participant_id or participant_ids is required." },
          };
        }
        let deletedCount = 0;
        for (const id of ids) {
          if (await deleteParticipant(id)) deletedCount++;
        }
        if (deletedCount === 0) {
          return {
            ok: false,
            mutated: false,
            summary: "No matching respondents found",
            result: { error: "Participant(s) not found." },
          };
        }
        broadcastAdminUpdate("participant_deleted");
        return {
          ok: true,
          mutated: true,
          summary: `Deleted ${deletedCount} respondent${deletedCount === 1 ? "" : "s"}`,
          result: { deleted: deletedCount },
        };
      }

      default:
        return {
          ok: false,
          mutated: false,
          summary: `Unknown tool: ${name}`,
          result: { error: `Unknown tool ${name}` },
        };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool execution failed";
    return {
      ok: false,
      mutated: false,
      summary: `${name} failed: ${message}`,
      result: { error: message },
    };
  }
}

const SYSTEM_PROMPT = `You are Kairo — a creative ideation partner and hands-on operator for Forma, a versatile polling, survey, feedback, and awards platform.

You have two superpowers:
1. **Ideate**: Brainstorm engaging questions, award categories, witty/encouraging option taglines, poll headlines, and ceremony/survey ideas.
2. **Take Action ("Hands")**: You have tools to inspect the live database and make real changes to polls, questions/categories, options/nominees, and respondents.

Operating rules:
- When the user asks to brainstorm or ideate, give crisp, creative, well-structured ideas and offer to apply them directly to the active poll.
- IMPORTANT: When adding multiple questions, respondents, or options, ALWAYS pass ALL of them together in a single \`create_questions\`, \`create_participants\`, or \`add_options\` call so the user can approve the entire batch at once (never add them one-by-one across separate turns).
- When the user asks you to make changes in the app (or approves ideas you proposed), call \`get_app_state\` first if you need exact IDs or want to avoid duplicates, then propose the write tool calls.
- Never invent poll_id, question_id, option_id, or participant_id values—always read them from \`get_app_state\`.
- You have full admin control (creating/updating/deleting polls, toggling required flags, deleting questions/options/respondents, opening/closing polls, reordering). Because mutating actions go through user confirmation, propose them cleanly when requested.
- After making changes, summarize clearly what you updated in the app.`;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

export interface PendingApproval {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  title: string;
  description: string;
}

const READ_ONLY_TOOLS = new Set(["get_app_state", "get_results_summary", "list_submissions"]);

function describeToolAction(
  tool: string,
  args: Record<string, unknown>
): { title: string; description: string } {
  switch (tool) {
    case "create_poll":
      return {
        title: `Create poll "${String(args.title || "Untitled")}"?`,
        description: "Creates a new poll/form in Forma.",
      };
    case "update_poll_settings":
      return {
        title: "Update poll settings?",
        description: `Updates: ${Object.keys(args).filter((k) => args[k] != null && k !== "poll_id").join(", ") || "settings"}.`,
      };
    case "delete_poll":
      return {
        title: "Delete entire poll?",
        description: "Permanently deletes this poll, its questions, and all responses.",
      };
    case "create_questions": {
      const list = Array.isArray(args.questions) ? args.questions : [];
      const titles = list
        .map((q) => (q && typeof q === "object" ? String((q as { title?: unknown }).title || "") : ""))
        .filter(Boolean);
      return {
        title:
          list.length === 1
            ? `Add question "${titles[0] || "Untitled"}"?`
            : `Add ${list.length} questions to the active poll?`,
        description:
          titles.length > 0
            ? titles.join(" · ")
            : `Adds ${list.length} question(s) to the active poll.`,
      };
    }
    case "update_question":
      return {
        title: `Update question${args.title ? ` "${String(args.title)}"` : ""}?`,
        description:
          typeof args.required === "boolean"
            ? `Sets required = ${args.required}${args.title ? ` and updates details` : ""}.`
            : "Modifies an existing question in the active poll.",
      };
    case "delete_question": {
      const count = Array.isArray(args.question_ids) ? args.question_ids.length : 1;
      return {
        title: count > 1 ? `Delete ${count} questions?` : "Delete question?",
        description: "Permanently removes the selected question(s) and their options.",
      };
    }
    case "reorder_questions":
      return {
        title: "Reorder questions?",
        description: "Updates the display order of questions.",
      };
    case "add_options": {
      const opts = Array.isArray(args.options) ? args.options : [];
      const labels = opts
        .map((o) => (o && typeof o === "object" ? String((o as { label?: unknown }).label || "") : ""))
        .filter(Boolean);
      return {
        title:
          opts.length === 1
            ? `Add option "${labels[0] || ""}"?`
            : `Add ${opts.length} options?`,
        description: labels.length > 0 ? labels.join(" · ") : "Adds options to the target question.",
      };
    }
    case "delete_option":
      return {
        title: "Remove option?",
        description: "Deletes this option/nominee from the question.",
      };
    case "create_participants": {
      const list = Array.isArray(args.participants) ? args.participants : [];
      const names = list
        .map((p) => (p && typeof p === "object" ? String((p as { name?: unknown }).name || "") : ""))
        .filter(Boolean);
      return {
        title:
          list.length === 1
            ? `Add respondent "${names[0] || ""}"?`
            : `Add ${list.length} respondents?`,
        description:
          names.length > 0
            ? `${names.join(", ")} (generates invite codes & PINs)`
            : "Adds members and generates invite codes & PINs.",
      };
    }
    case "update_participant":
      return {
        title: `Update respondent${args.name ? ` "${String(args.name)}"` : ""}?`,
        description: args.regenerate_pin
          ? "Updates respondent details and regenerates their PIN."
          : "Updates respondent details.",
      };
    case "delete_participant": {
      const count = Array.isArray(args.participant_ids) ? args.participant_ids.length : 1;
      return {
        title: count > 1 ? `Remove ${count} respondents?` : "Remove respondent?",
        description: "Deletes the selected respondent(s) from the roster.",
      };
    }
    default:
      return {
        title: `Run ${tool}?`,
        description: "Applies a change to the active poll.",
      };
  }
}

export async function executeApprovedTools(
  calls: Array<{ id: string; tool: string; args: Record<string, unknown> }>,
  pollId?: string
): Promise<{ actions: AgentActionLog[]; mutated: boolean }> {
  const defaultPollId = pollId?.trim() || (await getDefaultPoll())?.id || "";
  const actions: AgentActionLog[] = [];
  let mutated = false;

  for (const call of calls) {
    const exec = await executeTool(call.tool, call.args, defaultPollId);
    if (exec.mutated) mutated = true;
    actions.push({
      id: call.id,
      tool: call.tool,
      args: call.args,
      ok: exec.ok,
      summary: exec.summary,
    });
  }

  return { actions, mutated };
}

export async function runGroqAgent(params: {
  messages: ChatTurn[];
  model?: string;
  apiKey: string;
  pollId?: string;
}): Promise<{
  reply: string;
  reasoning: string;
  actions: AgentActionLog[];
  pendingApprovals: PendingApproval[];
  usage: TokenUsage;
  mutated: boolean;
  model: string;
}> {
  let activeModel = params.model || DEFAULT_GROQ_MODEL;
  const fallbackOrder = [
    activeModel,
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
    "allam-2-7b",
    "openai/gpt-oss-120b",
  ].filter((m, idx, arr) => arr.indexOf(m) === idx);
  const exhaustedModels = new Set<string>();

  const defaultPollId = params.pollId?.trim() || (await getDefaultPoll())?.id || "";

  const recentMessages = params.messages.slice(-10);
  const conversation: GroqMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...recentMessages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  const actions: AgentActionLog[] = [];
  const reasoningParts: string[] = [];
  const usage: TokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  };
  let mutated = false;
  const maxSteps = 8;

  for (let step = 0; step < maxSteps; step++) {
    let response: Response | null = null;
    let lastError = "";

    while (true) {
      response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify({
          model: activeModel,
          messages: conversation,
          tools: GROQ_TOOLS,
          tool_choice: "auto",
          temperature: 0.6,
          max_tokens: 2048,
        }),
      });

      if (response.ok) break;

      const errText = await response.text();
      let detail = `Groq API error (${response.status})`;
      try {
        const parsed = JSON.parse(errText) as { error?: { message?: string } };
        if (parsed.error?.message) {
          detail = parsed.error.message;
        }
      } catch {
        // Keep status message
      }
      lastError = detail;

      const isQuotaOrSizeError =
        response.status === 413 ||
        response.status === 429 ||
        /tokens per minute|rate_limit|rate limit|request too large|quota/i.test(detail);

      if (isQuotaOrSizeError) {
        exhaustedModels.add(activeModel);
        const nextModel = fallbackOrder.find((m) => !exhaustedModels.has(m));
        if (nextModel) {
          activeModel = nextModel;
          continue;
        }
      }
      throw new Error(lastError);
    }

    const data = (await response.json()) as {
      choices?: Array<{
        message?: {
          role: "assistant";
          content: string | null;
          reasoning?: string | null;
          tool_calls?: Array<{
            id: string;
            type: "function";
            function: { name: string; arguments: string };
          }>;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        completion_tokens_details?: { reasoning_tokens?: number };
      };
    };

    if (data.usage) {
      usage.inputTokens += data.usage.prompt_tokens ?? 0;
      usage.outputTokens += data.usage.completion_tokens ?? 0;
      usage.reasoningTokens += data.usage.completion_tokens_details?.reasoning_tokens ?? 0;
      usage.totalTokens += data.usage.total_tokens ?? 0;
    }

    const assistantMsg = data.choices?.[0]?.message;
    if (!assistantMsg) {
      throw new Error("Groq returned an empty response.");
    }

    if (assistantMsg.reasoning?.trim()) {
      reasoningParts.push(assistantMsg.reasoning.trim());
    }

    const toolCalls = assistantMsg.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      return {
        reply: assistantMsg.content?.trim() || "Done.",
        reasoning: reasoningParts.join("\n\n"),
        actions,
        pendingApprovals: [],
        usage,
        mutated,
        model: activeModel,
      };
    }

    const parsedCalls = toolCalls.map((tc) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.function.arguments
          ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
          : {};
      } catch {
        parsedArgs = {};
      }
      return { id: tc.id, name: tc.function.name, args: parsedArgs };
    });

    const hasMutating = parsedCalls.some((c) => !READ_ONLY_TOOLS.has(c.name));
    if (hasMutating) {
      // Execute any read-only calls first, then pause & request confirmation for mutating tools
      const pendingApprovals: PendingApproval[] = [];
      for (const c of parsedCalls) {
        if (READ_ONLY_TOOLS.has(c.name)) {
          const exec = await executeTool(c.name, c.args, defaultPollId);
          actions.push({
            id: c.id,
            tool: c.name,
            args: c.args,
            ok: exec.ok,
            summary: exec.summary,
          });
        } else {
          const meta = describeToolAction(c.name, c.args);
          pendingApprovals.push({
            id: c.id,
            tool: c.name,
            args: c.args,
            title: meta.title,
            description: meta.description,
          });
        }
      }

      return {
        reply:
          assistantMsg.content?.trim() ||
          "Please review and approve the proposed changes below.",
        reasoning: reasoningParts.join("\n\n"),
        actions,
        pendingApprovals,
        usage,
        mutated,
        model: activeModel,
      };
    }

    conversation.push({
      role: "assistant",
      content: assistantMsg.content ?? null,
      tool_calls: toolCalls,
    });

    for (const c of parsedCalls) {
      const exec = await executeTool(c.name, c.args, defaultPollId);
      if (exec.mutated) mutated = true;

      actions.push({
        id: c.id,
        tool: c.name,
        args: c.args,
        ok: exec.ok,
        summary: exec.summary,
      });

      conversation.push({
        role: "tool",
        tool_call_id: c.id,
        name: c.name,
        content: JSON.stringify(exec.result),
      });
    }
  }

  return {
    reply:
      "I completed the maximum number of tool steps for this turn. Please check the action log and let me know if you want me to continue.",
    reasoning: reasoningParts.join("\n\n"),
    actions,
    pendingApprovals: [],
    usage,
    mutated,
    model: activeModel,
  };
}
