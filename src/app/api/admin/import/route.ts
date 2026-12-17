import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  addQuestionOption,
  createParticipant,
  createQuestion,
  getDefaultPoll,
  getPollByIdOrSlug,
  listParticipantsAdmin,
} from "@/lib/db";
import { broadcastAdminUpdate } from "@/lib/events";
import type { QuestionType } from "@/lib/types";

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

const VALID_TYPES = new Set<QuestionType>([
  "single_choice",
  "multiple_choice",
  "short_text",
  "long_text",
  "rating",
  "yes_no",
]);

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      pollId?: string;
      type?: "respondents" | "questions";
      rawText?: string;
    };

    const poll = await getPollByIdOrSlug(body.pollId) ?? await getDefaultPoll();
    if (!poll) {
      return NextResponse.json({ error: "No project found." }, { status: 404 });
    }
    const raw = (body.rawText ?? "").trim();
    if (!raw) {
      return NextResponse.json({ error: "No import data provided." }, { status: 400 });
    }

    if (body.type === "respondents") {
      const existingNames = new Set(
        (await listParticipantsAdmin(poll.id)).map((p) => p.name.trim().toLowerCase())
      );

      let items: { name: string; email?: string | null; phone?: string | null; pin?: string }[] = [];

      if (raw.startsWith("[") || raw.startsWith("{")) {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.participants)
          ? parsed.participants
          : Array.isArray(parsed.respondents)
          ? parsed.respondents
          : [];
        items = arr
          .filter((x: unknown) => x && typeof x === "object" && typeof (x as { name?: unknown }).name === "string")
          .map((x: { name: string; email?: string | null; phone?: string | null; pin?: string }) => ({
            name: x.name.trim(),
            email: x.email ? String(x.email).trim() : null,
            phone: x.phone ? String(x.phone).trim() : null,
            pin: x.pin ? String(x.pin).trim() : undefined,
          }));
      } else {
        const lines = raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length > 0) {
          const firstCells = parseCsvRow(lines[0]).map((c) => c.toLowerCase());
          const hasHeader =
            firstCells.includes("name") ||
            firstCells.includes("email") ||
            firstCells.includes("phone");

          if (hasHeader) {
            const nameIdx = firstCells.indexOf("name");
            const emailIdx = firstCells.indexOf("email");
            const phoneIdx = firstCells.indexOf("phone");
            const pinIdx = firstCells.indexOf("pin");

            for (const line of lines.slice(1)) {
              const cells = parseCsvRow(line);
              const name = (nameIdx >= 0 ? cells[nameIdx] : cells[0])?.trim();
              if (!name) continue;
              items.push({
                name,
                email: emailIdx >= 0 && cells[emailIdx] ? cells[emailIdx] : null,
                phone: phoneIdx >= 0 && cells[phoneIdx] ? cells[phoneIdx] : null,
                pin: pinIdx >= 0 && cells[pinIdx] ? cells[pinIdx] : undefined,
              });
            }
          } else {
            for (const line of lines) {
              const cells = parseCsvRow(line);
              const name = cells[0]?.trim();
              if (!name) continue;
              items.push({
                name,
                email: cells[1] || null,
                phone: cells[2] || null,
              });
            }
          }
        }
      }

      let importedCount = 0;
      let skippedCount = 0;
      for (const item of items) {
        if (!item.name) continue;
        const key = item.name.toLowerCase();
        if (existingNames.has(key)) {
          skippedCount++;
          continue;
        }
        existingNames.add(key);
        await createParticipant({
          poll_id: poll.id,
          name: item.name,
          email: item.email,
          phone: item.phone,
          pin: item.pin,
        });
        importedCount++;
      }

      broadcastAdminUpdate("participant_created");
      return NextResponse.json({ ok: true, importedCount, skippedCount });
    }

    if (body.type === "questions") {
      interface ImportQuestion {
        title: string;
        description?: string;
        question_type?: QuestionType;
        required?: boolean;
        min_selections?: number | null;
        max_selections?: number | null;
        special_instruction?: string | null;
        options?: { label: string; description?: string | null }[];
      }

      let items: ImportQuestion[] = [];

      if (raw.startsWith("[") || raw.startsWith("{")) {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.questions)
          ? parsed.questions
          : [];
        items = arr
          .filter((q: unknown) => q && typeof q === "object" && typeof (q as { title?: unknown }).title === "string")
          .map(
            (q: {
              title: string;
              description?: string;
              question_type?: string;
              required?: boolean;
              min_selections?: number | null;
              max_selections?: number | null;
              special_instruction?: string | null;
              options?: ({ label?: string; description?: string | null } | string)[];
            }) => ({
              title: q.title.trim(),
              description: q.description ?? "",
              question_type: VALID_TYPES.has(q.question_type as QuestionType)
                ? (q.question_type as QuestionType)
                : "single_choice",
              required: q.required !== false,
              min_selections: typeof q.min_selections === "number" ? q.min_selections : null,
              max_selections: typeof q.max_selections === "number" ? q.max_selections : null,
              special_instruction: q.special_instruction ?? null,
              options: Array.isArray(q.options)
                ? q.options
                    .map((o) =>
                      typeof o === "string"
                        ? { label: o.trim() }
                        : { label: String(o.label ?? "").trim(), description: o.description ?? null }
                    )
                    .filter((o) => o.label.length > 0)
                : [],
            })
          );
      } else {
        const lines = raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const firstCells = parseCsvRow(lines[0] ?? "").map((c) => c.toLowerCase());
        const hasHeader = firstCells.includes("title") && firstCells.includes("type");
        const startIdx = hasHeader ? 1 : 0;

        for (const line of lines.slice(startIdx)) {
          const cells = parseCsvRow(line);
          const title = cells[0]?.trim();
          if (!title) continue;
          const qType = VALID_TYPES.has(cells[2] as QuestionType)
            ? (cells[2] as QuestionType)
            : "single_choice";
          const optsRaw = cells[7] || "";
          const options = optsRaw
            ? optsRaw
                .split("|")
                .map((s) => s.trim())
                .filter(Boolean)
                .map((label) => ({ label }))
            : [];
          items.push({
            title,
            description: cells[1] ?? "",
            question_type: qType,
            required: cells[3] ? cells[3].toLowerCase() !== "false" : true,
            min_selections: cells[4] ? parseInt(cells[4], 10) || null : null,
            max_selections: cells[5] ? parseInt(cells[5], 10) || null : null,
            special_instruction: cells[6] || null,
            options,
          });
        }
      }

      let importedCount = 0;
      for (const item of items) {
        if (!item.title) continue;
        const created = await createQuestion({
          poll_id: poll.id,
          title: item.title,
          description: item.description ?? "",
          question_type: item.question_type ?? "single_choice",
          required: item.required ?? true,
          min_selections: item.min_selections ?? null,
          max_selections: item.max_selections ?? null,
          special_instruction: item.special_instruction ?? null,
        });
        for (const opt of item.options ?? []) {
          await addQuestionOption({
            question_id: created.id,
            label: opt.label,
            description: opt.description ?? null,
          });
        }
        importedCount++;
      }

      broadcastAdminUpdate("question_created");
      return NextResponse.json({ ok: true, importedCount, skippedCount: 0 });
    }

    return NextResponse.json({ error: "Unsupported import type." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse import data." },
      { status: 400 }
    );
  }
}
