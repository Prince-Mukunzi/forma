import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { calculatePollResults, getDefaultPoll } from "@/lib/db";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const pollId = searchParams.get("pollId") || getDefaultPoll().id;
  const format = searchParams.get("format") === "csv" ? "csv" : "json";

  try {
    const results = calculatePollResults(pollId, true);

    if (format === "csv") {
      const rows: string[] = [
        ["Question", "Type", "Response / Option", "Count", "Share / Avg"].join(","),
      ];
      for (const q of results.questions) {
        if (q.standings.length > 0) {
          for (const s of q.standings) {
            rows.push(
              [
                `"${q.title.replace(/"/g, '""')}"`,
                q.question_type,
                `"${s.label.replace(/"/g, '""')}"`,
                String(s.votes),
                `${s.percentage}%`,
              ].join(",")
            );
          }
        }
        for (const t of q.text_responses) {
          rows.push(
            [
              `"${q.title.replace(/"/g, '""')}"`,
              q.question_type,
              `"${t.respondent}: ${t.text.replace(/"/g, '""')}"`,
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
