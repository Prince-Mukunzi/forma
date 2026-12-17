import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  calculatePollResults,
  getDefaultPoll,
  getPollByIdOrSlug,
  listAllSubmissions,
  listParticipantsAdmin,
  listQuestionsWithOptions,
} from "@/lib/db";

function csvCell(val: string | number | boolean | null | undefined): string {
  const s = val == null ? "" : String(val);
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const pollId = searchParams.get("pollId") || (await getDefaultPoll())?.id;
  if (!pollId) {
    return NextResponse.json({ error: "No project found." }, { status: 404 });
  }
  const type = searchParams.get("type") || "results";
  const format = searchParams.get("format") === "csv" ? "csv" : "json";

  try {
    const poll = await getPollByIdOrSlug(pollId);
    if (!poll) {
      return NextResponse.json({ error: "Poll not found." }, { status: 404 });
    }

    if (type === "respondents") {
      const participants = await listParticipantsAdmin(poll.id);
      if (format === "csv") {
        const rows = [
          ["Name", "Email", "Phone", "Invite Code", "PIN", "Status"].join(","),
          ...participants.map((p) =>
            [
              csvCell(p.name),
              csvCell(p.email),
              csvCell(p.phone),
              csvCell(p.invite_code),
              csvCell(p.pin_display),
              csvCell(p.voting_status),
            ].join(",")
          ),
        ];
        return new NextResponse(rows.join("\n"), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${poll.slug}-respondents.csv"`,
          },
        });
      }
      return new NextResponse(
        JSON.stringify(
          participants.map((p) => ({
            name: p.name,
            email: p.email,
            phone: p.phone,
            invite_code: p.invite_code,
            pin: p.pin_display,
            voting_status: p.voting_status,
          })),
          null,
          2
        ),
        {
          headers: {
            "Content-Type": "application/json",
            "Content-Disposition": `attachment; filename="${poll.slug}-respondents.json"`,
          },
        }
      );
    }

    if (type === "questions") {
      const questions = await listQuestionsWithOptions(poll.id);
      if (format === "csv") {
        const rows = [
          [
            "Title",
            "Description",
            "Type",
            "Required",
            "Min Selections",
            "Max Selections",
            "Special Instruction",
            "Options",
          ].join(","),
          ...questions.map((q) =>
            [
              csvCell(q.title),
              csvCell(q.description),
              csvCell(q.question_type),
              csvCell(q.required),
              csvCell(q.min_selections),
              csvCell(q.max_selections),
              csvCell(q.special_instruction),
              csvCell(q.options.map((o) => o.label).join(" | ")),
            ].join(",")
          ),
        ];
        return new NextResponse(rows.join("\n"), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${poll.slug}-questions.csv"`,
          },
        });
      }
      return new NextResponse(
        JSON.stringify(
          {
            poll: { title: poll.title, description: poll.description },
            questions: questions.map((q) => ({
              title: q.title,
              description: q.description,
              question_type: q.question_type,
              required: q.required,
              min_selections: q.min_selections,
              max_selections: q.max_selections,
              special_instruction: q.special_instruction,
              options: q.options.map((o) => ({ label: o.label, description: o.description })),
            })),
          },
          null,
          2
        ),
        {
          headers: {
            "Content-Type": "application/json",
            "Content-Disposition": `attachment; filename="${poll.slug}-questions.json"`,
          },
        }
      );
    }

    if (type === "submissions") {
      const submissions = await listAllSubmissions(poll.id);
      const questions = await listQuestionsWithOptions(poll.id);
      if (format === "csv") {
        const header = [
          "Respondent",
          "Status",
          "Timestamp",
          ...questions.map((q) => csvCell(q.title)),
        ].join(",");
        const rows = submissions.map((sub) => {
          const byQ = new Map(sub.answers.map((a) => [a.question_id, a.display_value]));
          return [
            csvCell(sub.participant_name ?? "Anonymous"),
            csvCell(sub.status ?? "completed"),
            csvCell(sub.submitted_at),
            ...questions.map((q) => csvCell(byQ.get(q.id) ?? "")),
          ].join(",");
        });
        return new NextResponse([header, ...rows].join("\n"), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${poll.slug}-ballots.csv"`,
          },
        });
      }
      return new NextResponse(JSON.stringify(submissions, null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${poll.slug}-ballots.json"`,
        },
      });
    }

    const results = await calculatePollResults(pollId, true);

    if (format === "csv") {
      const rows: string[] = [
        ["Question", "Type", "Response / Option", "Count", "Share / Avg"].join(","),
      ];
      for (const q of results.questions) {
        if (q.standings.length > 0) {
          for (const s of q.standings) {
            rows.push(
              [
                csvCell(q.title),
                q.question_type,
                csvCell(s.label),
                String(s.votes),
                `${s.percentage}%`,
              ].join(",")
            );
          }
        }
        for (const t of q.text_responses) {
          rows.push(
            [
              csvCell(q.title),
              q.question_type,
              csvCell(`${t.respondent}: ${t.text}`),
              "1",
              t.submitted_at,
            ].join(",")
          );
        }
      }
      return new NextResponse(rows.join("\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${results.poll.slug}-results.csv"`,
        },
      });
    }

    return new NextResponse(JSON.stringify(results, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${results.poll.slug}-results.json"`,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "RESULTS_LOCKED") {
      return NextResponse.json(
        { error: "Close the poll before exporting results." },
        { status: 403 }
      );
    }
    return NextResponse.json({ error: "Export failed." }, { status: 500 });
  }
}
