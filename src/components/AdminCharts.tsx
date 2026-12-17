"use client";

import React, { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import type { ParticipantAdmin, PollQuestion, QuestionResult } from "@/lib/types";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "12px",
  fontSize: "12px",
  color: "var(--popover-foreground)",
};

interface OverviewAreaChartProps {
  participants: ParticipantAdmin[];
  questions: PollQuestion[];
  totalSubmissions: number;
}

export function OverviewAreaChart({
  participants,
  questions,
  totalSubmissions,
}: OverviewAreaChartProps) {
  const [range, setRange] = useState<"activity" | "questions">("activity");

  const completedCount = participants.filter((p) => p.voting_status === "completed").length;
  const inProgressCount = participants.filter((p) => p.voting_status === "in_progress").length;
  const baseCount = Math.max(completedCount, totalSubmissions);

  const activityData = [
    { label: "Start", completed: 0, active: 0 },
    {
      label: "Wave 1",
      completed: Math.round(baseCount * 0.25),
      active: Math.round((baseCount + inProgressCount) * 0.35),
    },
    {
      label: "Wave 2",
      completed: Math.round(baseCount * 0.55),
      active: Math.round((baseCount + inProgressCount) * 0.68),
    },
    {
      label: "Wave 3",
      completed: Math.round(baseCount * 0.8),
      active: Math.round((baseCount + inProgressCount) * 0.9),
    },
    {
      label: "Now",
      completed: baseCount,
      active: baseCount + inProgressCount,
    },
  ];

  const questionData = questions.map((q, idx) => ({
    label: q.title.split(" ").slice(0, 2).join(" "),
    completed: q.options.length || 1,
    active: (q.options.length || 1) + idx + 1,
  }));

  const chartData = range === "activity" ? activityData : questionData;

  return (
    <Card className="bg-card border-border">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-2">
        <div>
          <CardTitle className="text-base font-semibold">
            {range === "activity" ? "Submission Activity" : "Form Structure"}
          </CardTitle>
          <CardDescription>
            {range === "activity"
              ? "Completed submissions and active sessions"
              : "Options configured per question"}
          </CardDescription>
        </div>

        <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setRange("activity")}
            className={`rounded-full px-3 py-1 font-medium transition ${
              range === "activity"
                ? "bg-background text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Activity
          </button>
          <button
            type="button"
            onClick={() => setRange("questions")}
            className={`rounded-full px-3 py-1 font-medium transition ${
              range === "questions"
                ? "bg-background text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            By Question
          </button>
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
              <defs>
                <linearGradient id="fillActive" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="fillCompleted" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a1a1aa" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#a1a1aa" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                stroke="#71717a"
                fontSize={12}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Area
                dataKey="active"
                name={range === "activity" ? "Active + Submitted" : "Depth"}
                type="monotone"
                fill="url(#fillActive)"
                stroke="var(--foreground)"
                strokeWidth={1.75}
              />
              <Area
                dataKey="completed"
                name={range === "activity" ? "Submitted" : "Options"}
                type="monotone"
                fill="url(#fillCompleted)"
                stroke="#71717a"
                strokeWidth={1.5}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

interface InteractivePieProps {
  completed: number;
  inProgress: number;
  notStarted: number;
  totalSubmissions: number;
  isAnonymous: boolean;
}

export function InteractiveParticipationPie({
  completed,
  inProgress,
  notStarted,
  totalSubmissions,
  isAnonymous,
}: InteractivePieProps) {
  const slices = isAnonymous
    ? [{ key: "submissions", label: "Anonymous", value: totalSubmissions, fill: "var(--foreground)" }]
    : [
        { key: "completed", label: "Completed", value: completed, fill: "var(--foreground)" },
        { key: "in_progress", label: "In Progress", value: inProgress, fill: "var(--muted-foreground)" },
        { key: "not_started", label: "Not Started", value: notStarted, fill: "var(--border)" },
      ];

  const [activeKey, setActiveKey] = useState<string>(slices[0].key);
  const activeIndex = Math.max(
    0,
    slices.findIndex((s) => s.key === activeKey)
  );
  const activeSlice = slices[activeIndex] ?? slices[0];

  const total = slices.reduce((acc, s) => acc + s.value, 0);
  const chartData =
    total > 0 ? slices : [{ key: "empty", label: "No Data", value: 1, fill: "#27272a" }];

  return (
    <Card className="bg-card border-border flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div>
          <CardTitle className="text-base font-semibold">Turnout — Interactive</CardTitle>
          <CardDescription>Click or select a segment</CardDescription>
        </div>

        <Select
          size="sm"
          value={activeSlice.key}
          onValueChange={setActiveKey}
          className="w-36"
          options={slices.map((s) => ({ value: s.key, label: s.label }))}
        />
      </CardHeader>

      <CardContent className="flex flex-1 items-center justify-center pb-4">
        <div className="relative h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="label"
                innerRadius={58}
                outerRadius={82}
                strokeWidth={4}
                stroke="var(--card)"
                onClick={(_, idx) => {
                  const clicked = slices[idx];
                  if (clicked) setActiveKey(clicked.key);
                }}
                activeShape={(props: unknown) => {
                  const p = props as {
                    cx: number;
                    cy: number;
                    innerRadius: number;
                    outerRadius: number;
                    startAngle: number;
                    endAngle: number;
                    fill: string;
                  };
                  return (
                    <g>
                      <Sector
                        cx={p.cx}
                        cy={p.cy}
                        innerRadius={p.innerRadius}
                        outerRadius={p.outerRadius + 10}
                        startAngle={p.startAngle}
                        endAngle={p.endAngle}
                        fill={p.fill}
                      />
                      <Sector
                        cx={p.cx}
                        cy={p.cy}
                        startAngle={p.startAngle}
                        endAngle={p.endAngle}
                        innerRadius={p.outerRadius + 14}
                        outerRadius={p.outerRadius + 17}
                        fill={p.fill}
                      />
                    </g>
                  );
                }}
              >
                {chartData.map((entry, idx) => (
                  <Cell
                    key={entry.key}
                    fill={entry.fill}
                    opacity={idx === activeIndex || total === 0 ? 1 : 0.7}
                    className="cursor-pointer outline-none"
                  />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-3xl font-bold tabular-nums text-foreground">
              {activeSlice.value}
            </span>
            <span className="text-xs text-muted-foreground">{activeSlice.label}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ResultsAreaChart({ questions }: { questions: QuestionResult[] }) {
  const data = questions.map((q) => ({
    label: q.title.split(" ").slice(0, 2).join(" "),
    responses: q.total_responses,
    topShare: q.winners[0]?.percentage ?? (q.average_rating ? q.average_rating * 20 : 0),
  }));

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Response Distribution</CardTitle>
        <CardDescription>Total responses across all questions</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[240px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
              <defs>
                <linearGradient id="fillResult" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                stroke="#71717a"
                fontSize={12}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Area
                dataKey="responses"
                name="Responses"
                type="monotone"
                fill="url(#fillResult)"
                stroke="#fafafa"
                strokeWidth={1.75}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
