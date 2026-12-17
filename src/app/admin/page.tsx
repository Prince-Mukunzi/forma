"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AiSparklesIcon,
  Award01Icon,
  BarChartIcon,
  Cancel01Icon,
  Copy01Icon,
  DashboardBrowsingIcon,
  Delete02Icon,
  Download01Icon,
  LinkSquare01Icon,
  Logout01Icon,
  Menu01Icon,
  More01Icon,
  PencilEdit02Icon,
  PlusSignIcon,
  RefreshIcon,
  Search01Icon,
  Settings01Icon,
  Shield01Icon,
  SidebarLeftIcon,
  SquareLock02Icon,
  SquareUnlock02Icon,
  Tick02Icon,
  TradeUpIcon,
  UserGroupIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { ResultsAreaChart } from "@/components/AdminCharts";
import { AdminAiDock } from "@/components/AdminAiDock";
import { AdminOnboarding } from "@/components/AdminOnboarding";
import { AppIcon } from "@/components/AppIcon";
import { CommandPalette, type CommandItem } from "@/components/CommandPalette";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToastViewport, type ToastItem } from "@/components/ui/toast";
import { FormBuilder } from "@/components/FormBuilder";
import { PresentationStudio } from "@/components/PresentationStudio";
import { TokenTemplateInput } from "@/components/TokenTemplateInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ThemeToggle } from "@/components/ThemeToggle";
import { authClient } from "@/lib/auth-client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  IdentityMode,
  ParticipantAdmin,
  Poll,
  PollQuestion,
  QuestionType,
  ResultsPayload,
  SubmissionRecord,
  VotingStatus,
} from "@/lib/types";

type AdminTab = "overview" | "participants" | "builder" | "results" | "presentation" | "settings";

interface OverviewMetrics {
  total_participants: number;
  completed_ballots: number;
  outstanding_ballots: number;
  in_progress_count: number;
  not_started_count: number;
  completion_percentage: number;
  total_submissions: number;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Single Choice",
  multiple_choice: "Multiple Choice",
  short_text: "Short Answer",
  long_text: "Paragraph",
  rating: "Rating (1–5)",
  yes_no: "Yes / No",
};

export default function AdminDashboardPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authIdentifier, setAuthIdentifier] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authUsername, setAuthUsername] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const { data: baSession } = authClient.useSession();
  const [currentAdminUser, setCurrentAdminUser] = useState<{
    name?: string | null;
    email?: string | null;
    username?: string | null;
  } | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [acctName, setAcctName] = useState("");
  const [acctUsername, setAcctUsername] = useState("");
  const [acctSavingProfile, setAcctSavingProfile] = useState(false);
  const [acctCurrentPassword, setAcctCurrentPassword] = useState("");
  const [acctNewPassword, setAcctNewPassword] = useState("");
  const [acctSavingPassword, setAcctSavingPassword] = useState(false);

  const displayUser = useMemo(() => {
    const ba = baSession?.user as
      | { name?: string | null; email?: string | null; username?: string | null }
      | undefined;
    return {
      name: ba?.name || currentAdminUser?.name || "Account",
      email: ba?.email || currentAdminUser?.email || "",
      username: ba?.username || currentAdminUser?.username || "",
    };
  }, [baSession?.user, currentAdminUser]);

  const [tab, setTab] = useState<AdminTab>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [polls, setPolls] = useState<Poll[]>([]);
  const [activePollId, setActivePollId] = useState<string | null>(null);
  const activePollIdRef = useRef<string | null>(null);
  const [hasLoadedOverview, setHasLoadedOverview] = useState(false);
  const [poll, setPoll] = useState<Poll | null>(null);

  useEffect(() => {
    activePollIdRef.current = activePollId;
  }, [activePollId]);
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [participants, setParticipants] = useState<ParticipantAdmin[]>([]);
  const [questions, setQuestions] = useState<PollQuestion[]>([]);
  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<"all" | VotingStatus>("all");
  const [memberSearch, setMemberSearch] = useState("");

  const [newPollModalOpen, setNewPollModalOpen] = useState(false);
  const [newPollTitle, setNewPollTitle] = useState("");
  const [newPollDesc, setNewPollDesc] = useState("");
  const [newPollMode, setNewPollMode] = useState<IdentityMode>("identified_pin");

  const [inspectedSubmission, setInspectedSubmission] = useState<SubmissionRecord | null>(null);
  const inspectedParticipantIdRef = useRef<string | null>(null);
  const [inspectTitle, setInspectTitle] = useState<string>("");
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectFilter, setInspectFilter] = useState<"all" | "answered" | "unanswered">("all");
  const [inspectSearch, setInspectSearch] = useState("");
  const [resultsView, setResultsView] = useState<"standings" | "submissions">("standings");
  const [resultsSearch, setResultsSearch] = useState("");
  const [expandedZeroIds, setExpandedZeroIds] = useState<Record<string, boolean>>({});
  const [expandedMvpName, setExpandedMvpName] = useState<string | null>(null);
  const [hideAnswers, setHideAnswers] = useState<boolean>(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("ff_admin_hide_answers") === "true") {
        setHideAnswers(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleHideAnswers = useCallback(() => {
    setHideAnswers((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("ff_admin_hide_answers", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    inspectedParticipantIdRef.current = inspectedSubmission?.participant_id ?? null;
  }, [inspectedSubmission]);

  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberPhone, setNewMemberPhone] = useState("");
  const [editingParticipant, setEditingParticipant] = useState<ParticipantAdmin | null>(null);
  const [editMemberName, setEditMemberName] = useState("");
  const [editMemberEmail, setEditMemberEmail] = useState("");
  const [editMemberPhone, setEditMemberPhone] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [importModalType, setImportModalType] = useState<"respondents" | "questions" | null>(null);
  const [importRawText, setImportRawText] = useState("");
  const [importing, setImporting] = useState(false);
  const [inviteTemplate, setInviteTemplate] = useState(
    "Hi {name}, you're invited to {poll}! Open your personal link: {link} and enter PIN: {pin}"
  );
  const [publicLinkTemplate, setPublicLinkTemplate] = useState(
    "You're invited to {poll}! Open here: {link}"
  );

  useEffect(() => {
    const saved = window.localStorage.getItem("pulse_invite_template");
    if (saved) setInviteTemplate(saved);
    const savedPublic = window.localStorage.getItem("forma_public_link_template");
    if (savedPublic) setPublicLinkTemplate(savedPublic);
  }, []);

  const [settingsDraft, setSettingsDraft] = useState<Partial<Poll>>({});
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    destructive?: boolean;
    infoOnly?: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: "",
    description: "",
    onConfirm: () => {},
  });

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const fetchOverview = useCallback(
    async (targetPollId?: string | null) => {
      try {
        const pid = targetPollId ?? activePollIdRef.current;
        const url = pid
          ? `/api/admin/overview?pollId=${encodeURIComponent(pid)}`
          : "/api/admin/overview";
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 401) {
          setAuthenticated(false);
          return;
        }
        const text = await res.text();
        if (!text) {
          setAuthenticated((prev) => (prev === null ? false : prev));
          return;
        }
        const data = JSON.parse(text);
        if (!res.ok) {
          pushToast({
            title: "Failed to load dashboard",
            description: data?.error || `Server error (${res.status})`,
          });
          setAuthenticated((prev) => (prev === null ? false : prev));
          return;
        }
        setPolls(data.polls || []);
        setPoll(data.poll);
        if (!pid && data.poll?.id) {
          setActivePollId(data.poll.id);
        }
        setSettingsDraft(data.poll || {});
        setOverview(data.overview);
        setParticipants(data.participants || []);
        setQuestions(data.questions || []);
        setHasLoadedOverview(true);
        setAuthenticated(true);
        setLastSyncedAt(new Date());
      } catch (err) {
        pushToast({
          title: "Connection error",
          description: err instanceof Error ? err.message : "Could not load dashboard data.",
        });
        setAuthenticated((prev) => (prev === null ? false : prev));
      }
    },
    [pushToast]
  );

  const fetchResults = useCallback(async (pid: string) => {
    const res = await fetch(`/api/admin/results?pollId=${encodeURIComponent(pid)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as ResultsPayload;
      setResults(data);
    } else {
      setResults(null);
    }

    const subRes = await fetch(`/api/admin/responses?pollId=${encodeURIComponent(pid)}`, {
      cache: "no-store",
    });
    if (subRes.ok) {
      const subData = await subRes.json();
      setSubmissions(subData.submissions || []);
    }
    setLastSyncedAt(new Date());
  }, []);

  useEffect(() => {
    fetch("/api/admin/auth")
      .then((r) => r.json())
      .then((d) => {
        if (d.authenticated) {
          if (d.user) setCurrentAdminUser(d.user);
          fetchOverview();
        } else {
          setAuthenticated(false);
        }
      })
      .catch(() => setAuthenticated(false));
  }, [fetchOverview]);

  useEffect(() => {
    if (!authenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === "f" || e.key.toLowerCase() === "k")
      ) {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated || !activePollId) return;
    const es = new EventSource(`/api/admin/stream?pollId=${encodeURIComponent(activePollId)}`);
    es.onopen = () => setLiveConnected(true);
    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.polls) setPolls(data.polls);
        if (data.poll) setPoll(data.poll);
        if (data.overview) setOverview(data.overview);
        if (data.participants) setParticipants(data.participants);
        if (
          data.eventType === "draft_updated" ||
          data.eventType === "vote_submitted" ||
          data.eventType === "participant_started"
        ) {
          fetch(`/api/admin/responses?pollId=${encodeURIComponent(activePollId)}`, {
            cache: "no-store",
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((subData) => {
              if (subData?.submissions) setSubmissions(subData.submissions);
            })
            .catch(() => {});

          fetch(`/api/admin/results?pollId=${encodeURIComponent(activePollId)}`, {
            cache: "no-store",
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((resData) => {
              if (resData?.questions) setResults(resData);
            })
            .catch(() => {});

          const openPid = inspectedParticipantIdRef.current;
          if (openPid) {
            fetch(
              `/api/admin/responses?pollId=${encodeURIComponent(activePollId)}&participantId=${encodeURIComponent(openPid)}`,
              { cache: "no-store" }
            )
              .then((r) => (r.ok ? r.json() : null))
              .then((resData) => {
                if (resData?.submission) setInspectedSubmission(resData.submission);
              })
              .catch(() => {});
          }
        }
      } catch {
        // ignore keepalive
      }
    };
    es.onerror = () => setLiveConnected(false);
    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [authenticated, activePollId]);

  // Serverless-safe live sync every 3s for real-time results & ballots across Vercel instances
  useEffect(() => {
    if (!authenticated || !activePollId) return;
    const interval = setInterval(() => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;
      fetchOverview(activePollId);
      fetchResults(activePollId);
      const openPid = inspectedParticipantIdRef.current;
      if (openPid) {
        fetch(
          `/api/admin/responses?pollId=${encodeURIComponent(activePollId)}&participantId=${encodeURIComponent(openPid)}`,
          { cache: "no-store" }
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((resData) => {
            if (resData?.submission) setInspectedSubmission(resData.submission);
          })
          .catch(() => {});
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [authenticated, activePollId, fetchOverview, fetchResults]);

  useEffect(() => {
    if (authenticated && poll?.id) {
      fetchResults(poll.id);
    } else {
      setResults(null);
      setSubmissions([]);
    }
  }, [authenticated, poll?.id, poll?.status, fetchResults]);

  const filteredOverviewParticipants = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return participants.filter((p) => {
      const matchesStatus = statusFilter === "all" || p.voting_status === statusFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.invite_code.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [participants, statusFilter, memberSearch]);

  const handleSelectPoll = async (pid: string) => {
    setActivePollId(pid);
    await fetchOverview(pid);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!authIdentifier.trim() || !authPassword) {
      setLoginError("Username (or email) and password are required.");
      return;
    }
    setAuthSubmitting(true);
    try {
      const identifier = authIdentifier.trim();
      const res = identifier.includes("@")
        ? await authClient.signIn.email({ email: identifier, password: authPassword })
        : await authClient.signIn.username({ username: identifier, password: authPassword });

      if (res.error) {
        setLoginError(res.error.message || "Invalid credentials.");
        return;
      }
      setAuthPassword("");
      const me = await fetch("/api/admin/auth").then((r) => r.json()).catch(() => null);
      if (me?.user) setCurrentAdminUser(me.user);
      await fetchOverview();
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!authName.trim() || !authUsername.trim() || !authEmail.trim() || authPassword.length < 8) {
      setLoginError("Enter name, username, email, and a password (8+ characters).");
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await authClient.signUp.email({
        name: authName.trim(),
        username: authUsername.trim(),
        email: authEmail.trim(),
        password: authPassword,
      });
      if (res.error) {
        setLoginError(res.error.message || "Could not create account.");
        return;
      }
      setAuthPassword("");
      const me = await fetch("/api/admin/auth").then((r) => r.json()).catch(() => null);
      if (me?.user) setCurrentAdminUser(me.user);
      await fetchOverview();
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await authClient.signOut().catch(() => {});
    await fetch("/api/admin/logout", { method: "POST" });
    setCurrentAdminUser(null);
    setAuthenticated(false);
  };

  const openAccountSettings = () => {
    setAcctName(displayUser.name === "Account" ? "" : displayUser.name);
    setAcctUsername(displayUser.username || "");
    setAcctCurrentPassword("");
    setAcctNewPassword("");
    setAccountModalOpen(true);
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acctName.trim()) return;
    setAcctSavingProfile(true);
    try {
      const res = await authClient.updateUser({
        name: acctName.trim(),
        ...(acctUsername.trim() ? { username: acctUsername.trim() } : {}),
      });
      if (res.error) {
        pushToast({
          title: "Profile update failed",
          description: res.error.message || "Could not update profile.",
        });
        return;
      }
      setCurrentAdminUser((prev) => ({
        ...prev,
        name: acctName.trim(),
        username: acctUsername.trim() || prev?.username,
      }));
      pushToast({ title: "Profile updated", description: acctName.trim() });
    } finally {
      setAcctSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acctCurrentPassword || acctNewPassword.length < 8) {
      pushToast({
        title: "Invalid password",
        description: "Enter your current password and a new password (8+ characters).",
      });
      return;
    }
    setAcctSavingPassword(true);
    try {
      const res = await authClient.changePassword({
        currentPassword: acctCurrentPassword,
        newPassword: acctNewPassword,
        revokeOtherSessions: false,
      });
      if (res.error) {
        pushToast({
          title: "Password change failed",
          description: res.error.message || "Could not change password.",
        });
        return;
      }
      setAcctCurrentPassword("");
      setAcctNewPassword("");
      pushToast({ title: "Password updated", description: "Your new password is active." });
    } finally {
      setAcctSavingPassword(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPollTitle.trim()) return;
    const res = await fetch("/api/admin/polls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newPollTitle,
        description: newPollDesc,
        identity_mode: newPollMode,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setNewPollTitle("");
      setNewPollDesc("");
      setNewPollModalOpen(false);
      setActivePollId(data.poll.id);
      await fetchOverview(data.poll.id);
      setTab("builder");
    }
  };

  const handleTogglePollStatus = () => {
    if (!poll) return;
    const prevStatus = poll.status;
    const nextStatus = prevStatus === "open" ? "closed" : "open";
    setConfirmState({
      open: true,
      title: nextStatus === "closed" ? `Close "${poll.title}"?` : `Reopen "${poll.title}"?`,
      description:
        nextStatus === "closed"
          ? "Respondents won't be able to submit while closed, and results will unlock."
          : "Results will be hidden again until the poll is closed.",
      confirmLabel: nextStatus === "closed" ? "Close Poll" : "Reopen Poll",
      onConfirm: async () => {
        const res = await fetch(`/api/admin/polls/${poll.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        if (res.ok) {
          const data = await res.json();
          setPoll(data.poll);
          fetchOverview(poll.id);
          pushToast({
            title: nextStatus === "closed" ? "Poll closed" : "Poll reopened",
            description: poll.title,
            actionLabel: "Undo",
            onAction: async () => {
              await fetch(`/api/admin/polls/${poll.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: prevStatus }),
              });
              fetchOverview(poll.id);
            },
          });
        }
      },
    });
  };

  const handleLaunchCeremony = async () => {
    if (!poll) return;
    if (poll.status !== "closed") {
      window.open(`/ceremony?poll=${encodeURIComponent(poll.slug)}`, "_blank");
      pushToast({
        title: "Opening live preview",
        description: "Poll is still open — voters cannot view the ceremony yet.",
      });
      return;
    }
    await fetch(`/api/admin/polls/${poll.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ceremony_unlocked: true }),
    });
    window.open(`/ceremony?poll=${encodeURIComponent(poll.slug)}`, "_blank");
    fetchOverview(poll.id);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poll) return;
    const previousPoll = { ...poll };
    const res = await fetch(`/api/admin/polls/${poll.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settingsDraft),
    });
    if (res.ok) {
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2000);
      fetchOverview(poll.id);
      pushToast({
        title: "Settings saved",
        description: poll.title,
        actionLabel: "Undo",
        onAction: async () => {
          await fetch(`/api/admin/polls/${poll.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: previousPoll.title,
              description: previousPoll.description,
              welcome_headline: previousPoll.welcome_headline,
              completion_headline: previousPoll.completion_headline,
              completion_message: previousPoll.completion_message,
              identity_mode: previousPoll.identity_mode,
            }),
          });
          fetchOverview(poll.id);
        },
      });
    }
  };

  const handleDeletePoll = () => {
    if (!poll) return;
    setConfirmState({
      open: true,
      title: `Delete "${poll.title}"?`,
      description: "This permanently removes the poll, its questions, and all submissions.",
      confirmLabel: "Delete Poll",
      destructive: true,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/polls/${poll.id}`, { method: "DELETE" });
        if (res.ok) {
          setActivePollId(null);
          await fetchOverview(null);
          setTab("overview");
          pushToast({ title: "Poll deleted", description: poll.title });
        } else {
          const data = await res.json();
          pushToast({ title: "Cannot delete poll", description: data.error || "At least one poll must exist." });
        }
      },
    });
  };

  const handleInspectParticipant = async (p: ParticipantAdmin) => {
    if (!poll) return;
    if (poll.identity_mode !== "identified_pin") {
      pushToast({
        title: "Responses are unlinked",
        description:
          poll.identity_mode === "hybrid_unlinked"
            ? "Secret Ballot mode does not link answers to respondents."
            : "This poll is Fully Anonymous.",
      });
      return;
    }
    if (p.voting_status === "not_started") {
      pushToast({
        title: "Not started yet",
        description: `${p.name} has not started voting yet.`,
      });
      return;
    }

    setInspectTitle(p.name);
    setInspectLoading(true);
    setInspectedSubmission(null);
    const res = await fetch(
      `/api/admin/responses?pollId=${encodeURIComponent(poll.id)}&participantId=${encodeURIComponent(
        p.id
      )}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = await res.json();
      setInspectedSubmission(data.submission);
    }
    setInspectLoading(false);
  };

  const handleUpdateParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingParticipant || !editMemberName.trim() || !poll) return;
    setEditSaving(true);
    try {
      const res = await fetch(`/api/admin/participants/${editingParticipant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editMemberName.trim(),
          email: editMemberEmail.trim() || null,
          phone: editMemberPhone.trim() || null,
        }),
      });
      if (res.ok) {
        setEditingParticipant(null);
        await Promise.all([fetchOverview(poll.id), fetchResults(poll.id)]);
        pushToast({
          title: "Respondent updated",
          description: editMemberName.trim(),
        });
      } else {
        pushToast({
          title: "Update failed",
          description: "Could not save respondent details.",
        });
      }
    } finally {
      setEditSaving(false);
    }
  };

  const handleRunImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poll || !importModalType || !importRawText.trim()) return;
    setImporting(true);
    try {
      const res = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pollId: poll.id,
          type: importModalType,
          rawText: importRawText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast({
          title: "Import failed",
          description: data?.error || "Could not parse import data.",
        });
        return;
      }
      setImportModalType(null);
      setImportRawText("");
      await fetchOverview(poll.id);
      pushToast({
        title: `Imported ${data.importedCount} ${importModalType}`,
        description:
          data.skippedCount > 0 ? `${data.skippedCount} duplicate(s) skipped.` : undefined,
      });
    } finally {
      setImporting(false);
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim() || !poll) return;
    const res = await fetch("/api/admin/participants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        poll_id: poll.id,
        name: newMemberName,
        email: newMemberEmail || null,
        phone: newMemberPhone || null,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const added = data.participant as ParticipantAdmin;
      setNewMemberName("");
      setNewMemberEmail("");
      setNewMemberPhone("");
      fetchOverview(poll.id);
      pushToast({
        title: "Respondent added",
        description: added.name,
        actionLabel: "Undo",
        onAction: async () => {
          await fetch(`/api/admin/participants/${added.id}`, { method: "DELETE" });
          fetchOverview(poll.id);
        },
      });
    }
  };

  const handleRegeneratePin = async (id: string) => {
    await fetch(`/api/admin/participants/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerate_pin: true }),
    });
    fetchOverview();
    pushToast({ title: "New PIN generated" });
  };

  const handleSendInviteEmail = async (p: ParticipantAdmin) => {
    try {
      const res = await fetch(`/api/admin/participants/${p.id}/send-invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customMessage: inviteTemplate }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast({
          title: "Email failed",
          description: data.error || "Could not send invite email.",
        });
        return;
      }
      pushToast({
        title: "Invite email sent",
        description: `Sent verification link & PIN to ${p.email}`,
      });
    } catch {
      pushToast({
        title: "Network error",
        description: "Could not send invite email.",
      });
    }
  };

  const handleResetParticipantVote = (p: ParticipantAdmin) => {
    setConfirmState({
      open: true,
      title: `Reset vote for ${p.name}?`,
      description:
        "This deletes their submitted ballot and in-progress draft so they can vote again from scratch.",
      confirmLabel: "Reset Vote",
      destructive: true,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/participants/${p.id}/reset-vote`, {
          method: "POST",
        });
        if (!res.ok) {
          pushToast({ title: "Reset failed", description: "Could not reset vote." });
          return;
        }
        fetchOverview();
        pushToast({
          title: "Vote reset",
          description: `${p.name} can now vote again.`,
        });
      },
    });
  };

  const handleResetAllVotes = () => {
    if (!poll) return;
    setConfirmState({
      open: true,
      title: "Reset all votes for this poll?",
      description:
        "This deletes all submitted ballots and active sessions for every respondent in this poll so everyone can revote.",
      confirmLabel: "Reset All Votes",
      destructive: true,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/polls/${poll.id}/reset-votes`, {
          method: "POST",
        });
        if (!res.ok) {
          pushToast({ title: "Reset failed", description: "Could not reset votes." });
          return;
        }
        fetchOverview(poll.id);
        pushToast({
          title: "All votes reset",
          description: "All respondents are back to Not Started.",
        });
      },
    });
  };

  const handleDeleteParticipant = (id: string, name: string) => {
    setConfirmState({
      open: true,
      title: `Remove ${name}?`,
      description: "They will be removed from this poll's respondent roster.",
      confirmLabel: "Remove",
      destructive: true,
      onConfirm: async () => {
        await fetch(`/api/admin/participants/${id}`, { method: "DELETE" });
        fetchOverview();
        pushToast({
          title: "Respondent removed",
          description: name,
          actionLabel: "Undo",
          onAction: async () => {
            if (!poll) return;
            await fetch("/api/admin/participants", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ poll_id: poll.id, name }),
            });
            fetchOverview(poll.id);
          },
        });
      },
    });
  };

  const copyInviteLink = (p: ParticipantAdmin) => {
    const url = `${window.location.origin}/vote?code=${p.invite_code}`;
    const formatted = inviteTemplate
      .replace(/\{name\}/gi, p.name)
      .replace(/\{poll\}/gi, poll?.title ?? "our poll")
      .replace(/\{link\}/gi, url)
      .replace(/\{pin\}/gi, p.pin_display)
      .replace(/\{code\}/gi, p.invite_code);
    navigator.clipboard.writeText(formatted);
    setCopiedId(p.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const copyPollShareLink = () => {
    if (!poll) return;
    const url = `${window.location.origin}/vote?poll=${poll.slug}`;
    const formatted = publicLinkTemplate
      .replace(/\{poll\}/gi, poll.title)
      .replace(/\{link\}/gi, url);
    navigator.clipboard.writeText(formatted);
    setCopiedId("poll-link");
    pushToast({
      title: "Public link copied",
      description: "Copied with your custom invite message.",
    });
    setTimeout(() => setCopiedId(null), 1800);
  };

  const commandItems: CommandItem[] = useMemo(() => {
    const items: CommandItem[] = [
      {
        id: "page-overview",
        group: "Pages",
        label: "Dashboard Overview",
        hint: "Metrics & Charts",
        onSelect: () => setTab("overview"),
      },
      {
        id: "page-participants",
        group: "Pages",
        label: "Respondents & Roster",
        hint: `${participants.length} members`,
        onSelect: () => setTab("participants"),
      },
      {
        id: "page-builder",
        group: "Pages",
        label: "Form & Question Builder",
        hint: `${questions.length} questions`,
        onSelect: () => setTab("builder"),
      },
      {
        id: "page-results",
        group: "Pages",
        label: "Results & Individual Responses",
        onSelect: () => setTab("results"),
      },
      {
        id: "page-settings",
        group: "Pages",
        label: "Poll Settings & Anonymity",
        onSelect: () => setTab("settings"),
      },
      {
        id: "act-new-poll",
        group: "Quick Actions",
        label: "Create New Poll / Form",
        onSelect: () => setNewPollModalOpen(true),
      },
      {
        id: "act-preview",
        group: "Quick Actions",
        label: "Preview Respondent Experience",
        onSelect: () =>
          window.open(`/vote?poll=${encodeURIComponent(poll?.slug ?? "")}&preview=1`, "_blank"),
      },
      {
        id: "act-toggle",
        group: "Quick Actions",
        label: poll?.status === "open" ? "Close Active Poll" : "Reopen Active Poll",
        onSelect: handleTogglePollStatus,
      },
      {
        id: "act-ceremony",
        group: "Quick Actions",
        label: "Launch Presentation Mode",
        onSelect: handleLaunchCeremony,
      },
    ];

    for (const pl of polls) {
      items.push({
        id: `poll-${pl.id}`,
        group: "Switch Poll",
        label: pl.title,
        hint: pl.status === "open" ? "Open" : "Closed",
        onSelect: () => handleSelectPoll(pl.id),
      });
    }

    return items;
  }, [participants.length, questions.length, poll, polls]);

  if (authenticated === null) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background text-xs text-muted-foreground">
        Loading...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 360, damping: 28 }}
          className="w-full max-w-sm"
        >
          <Card className="bg-card border-border">
            <CardHeader className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-secondary">
                  <AppIcon icon={Shield01Icon} size={18} />
                </div>
                <div className="inline-flex rounded-full border border-border bg-background p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("signin");
                      setLoginError(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      authMode === "signin"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("signup");
                      setLoginError(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      authMode === "signup"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              </div>
              <div>
                <CardTitle className="text-xl">
                  {authMode === "signin" ? "Workspace Login" : "Create Account"}
                </CardTitle>
                <CardDescription>
                  {authMode === "signin"
                    ? "Sign in with your username or email and password."
                    : "Create an organizer account to build and manage projects."}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {authMode === "signin" ? (
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <Input
                    type="text"
                    value={authIdentifier}
                    onChange={(e) => setAuthIdentifier(e.target.value)}
                    placeholder="Username or email"
                    autoComplete="username"
                    autoFocus
                  />
                  <Input
                    type="password"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                  />
                  {loginError && <p className="text-xs text-destructive">{loginError}</p>}
                  <Button type="submit" className="w-full" disabled={authSubmitting}>
                    {authSubmitting ? "Signing in..." : "Sign In"}
                  </Button>
                  <Link
                    href="/"
                    className="block text-center text-xs text-muted-foreground hover:text-foreground"
                  >
                    ← Back to Public Form
                  </Link>
                </form>
              ) : (
                <form onSubmit={handleSignUp} className="space-y-3">
                  <Input
                    type="text"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Full name"
                    autoFocus
                  />
                  <Input
                    type="text"
                    value={authUsername}
                    onChange={(e) => setAuthUsername(e.target.value)}
                    placeholder="Username"
                    autoComplete="username"
                  />
                  <Input
                    type="email"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="Email address"
                    autoComplete="email"
                  />
                  <Input
                    type="password"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password (min 8 chars)"
                    autoComplete="new-password"
                  />
                  {loginError && <p className="text-xs text-destructive">{loginError}</p>}
                  <Button type="submit" className="w-full" disabled={authSubmitting}>
                    {authSubmitting ? "Creating account..." : "Create Account"}
                  </Button>
                  <Link
                    href="/"
                    className="block text-center text-xs text-muted-foreground hover:text-foreground"
                  >
                    ← Back to Public Form
                  </Link>
                </form>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  if (authenticated && hasLoadedOverview && polls.length === 0 && !poll) {
    return (
      <AdminOnboarding
        userName={baSession?.user?.name ?? null}
        onLogout={handleLogout}
        onCreated={async (pollId) => {
          setActivePollId(pollId);
          await fetchOverview(pollId);
          setTab("overview");
        }}
      />
    );
  }

  const navItems: {
    id: AdminTab;
    label: string;
    icon: IconSvgElement;
    badge?: number;
  }[] = [
    { id: "overview", label: "Dashboard", icon: DashboardBrowsingIcon },
    { id: "participants", label: "Respondents", icon: UserGroupIcon, badge: participants.length },
    { id: "builder", label: "Form Builder", icon: Award01Icon, badge: questions.length },
    { id: "results", label: "Results", icon: BarChartIcon, badge: submissions.length },
    { id: "presentation", label: "Presentation", icon: AiSparklesIcon },
    { id: "settings", label: "Settings", icon: Settings01Icon },
  ];

  const selectTab = (id: AdminTab) => {
    setTab(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarBody = (isMobile: boolean) => (
    <>
      <div className="space-y-4">
        <div className="space-y-2 px-1">
          <div className="flex items-center justify-between px-1">
            <span className="text-sm font-semibold tracking-tight">Forma Studio</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setNewPollModalOpen(true);
                  if (isMobile) setMobileMenuOpen(false);
                }}
                title="New Poll"
                className="rounded-full p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              >
                <AppIcon icon={PlusSignIcon} size={16} />
              </button>
              {isMobile && (
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  title="Close menu"
                  className="rounded-full p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                >
                  <AppIcon icon={Cancel01Icon} size={16} />
                </button>
              )}
            </div>
          </div>

          <Select
            value={poll?.id ?? ""}
            onValueChange={(id) => {
              handleSelectPoll(id);
              if (isMobile) setMobileMenuOpen(false);
            }}
            triggerClassName="bg-secondary text-xs font-medium"
            options={polls.map((p) => ({ value: p.id, label: p.title }))}
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCommandOpen(true);
              if (isMobile) setMobileMenuOpen(false);
            }}
            className="flex flex-1 items-center justify-between rounded-full bg-primary px-4 py-3 text-xs font-semibold text-primary-foreground transition hover:bg-[#E4E4E7] active:scale-[0.98]"
          >
            <span className="flex items-center gap-2">
              <AppIcon icon={Search01Icon} size={14} animateOnHover={false} />
              Quick Actions
            </span>
            <kbd className="rounded-full bg-black/10 px-2 py-0.5 font-mono text-[10px]">
              ⌘F
            </kbd>
          </button>
          <Link
            href={`/vote?poll=${encodeURIComponent(poll?.slug ?? "")}&preview=1`}
            target="_blank"
            title="Preview Respondent View"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-secondary text-muted-foreground transition hover:text-foreground"
          >
            <AppIcon icon={ViewIcon} size={15} />
          </Link>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`relative flex w-full items-center justify-between gap-2.5 rounded-full px-4 py-3 text-xs font-medium transition ${
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {active && !isMobile && (
                  <motion.span
                    layoutId="vega-sidebar-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-secondary"
                  />
                )}
                {active && isMobile && (
                  <span className="absolute inset-0 rounded-full bg-secondary" />
                )}
                <span className="relative z-10 flex items-center gap-2.5">
                  <AppIcon icon={item.icon} size={16} />
                  {item.label}
                </span>
                {typeof item.badge === "number" && (
                  <Badge
                    variant={active ? "outline" : "secondary"}
                    className="relative z-10 px-2 py-0.5 font-mono text-[10px] tabular-nums"
                  >
                    {item.badge}
                  </Badge>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-border pt-3.5">
          <p className="px-3.5 pb-1 text-[11px] font-medium text-muted-foreground">Controls</p>
          <button
            type="button"
            onClick={() => {
              handleTogglePollStatus();
              if (isMobile) setMobileMenuOpen(false);
            }}
            className="flex w-full items-center gap-2.5 rounded-full px-4 py-3 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <AppIcon
              icon={poll?.status === "open" ? SquareLock02Icon : SquareUnlock02Icon}
              size={16}
            />
            {poll?.status === "open" ? "Close Poll" : "Reopen Poll"}
          </button>

          <button
            type="button"
            onClick={() => {
              copyPollShareLink();
              if (isMobile) setMobileMenuOpen(false);
            }}
            className="flex w-full items-center gap-2.5 rounded-full px-4 py-3 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <AppIcon
              icon={copiedId === "poll-link" ? Tick02Icon : Copy01Icon}
              size={16}
            />
            {copiedId === "poll-link" ? "Link Copied" : "Copy Public Link"}
          </button>

          <button
            type="button"
            onClick={() => {
              handleLaunchCeremony();
              if (isMobile) setMobileMenuOpen(false);
            }}
            className="flex w-full items-center gap-2.5 rounded-full px-4 py-3 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <AppIcon icon={LinkSquare01Icon} size={16} />
            Presentation Mode
          </button>
        </div>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-full px-2.5 py-2 text-left transition hover:bg-secondary"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-xs font-semibold">
                {displayUser.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {displayUser.name}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {displayUser.username
                    ? `@${displayUser.username}`
                    : displayUser.email || "Account"}
                </p>
              </div>
            </div>
            <AppIcon icon={More01Icon} size={15} className="shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-56">
          <DropdownMenuItem
            onSelect={() => {
              if (isMobile) setMobileMenuOpen(false);
              openAccountSettings();
            }}
          >
            <AppIcon icon={Settings01Icon} size={14} />
            Account Settings
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={handleLogout}>
            <AppIcon icon={Logout01Icon} size={14} />
            Sign Out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      {/* Fixed Non-Scrollable Rhea Sidebar (Desktop) */}
      {sidebarOpen && (
        <aside className="hidden h-full w-64 shrink-0 flex-col justify-between overflow-hidden px-3 py-4 lg:flex">
          {renderSidebarBody(false)}
        </aside>
      )}

      {/* Mobile Slide-Over Sheet Sidebar (shadcn behavior) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col justify-between overflow-y-auto border-r border-border bg-background px-3 py-4 shadow-2xl"
            >
              {renderSidebarBody(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Inset Rhea Main Panel */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:p-2">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-card lg:rounded-3xl lg:border lg:border-border">
          <header className="flex h-12 items-center justify-between border-b border-border px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen((s) => !s)}
                className="hidden rounded-full p-1 text-muted-foreground transition hover:bg-white/5 hover:text-foreground lg:inline-flex"
                title="Toggle sidebar"
              >
                <AppIcon icon={SidebarLeftIcon} size={16} />
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                className="rounded-full p-1 text-muted-foreground hover:bg-white/5 lg:hidden"
              >
                <AppIcon icon={mobileMenuOpen ? Cancel01Icon : Menu01Icon} size={16} />
              </button>
              <div className="hidden h-4 w-px bg-primary/10 lg:block" />
              <span className="truncate text-sm font-medium">{poll?.title}</span>
              <Badge variant="secondary" className="text-[11px]">
                {poll?.status === "open" ? "Open" : "Closed"}
              </Badge>
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {poll && (
                <>
                  <button
                    type="button"
                    onClick={handleTogglePollStatus}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-medium transition ${
                      poll.status === "open"
                        ? "border-border bg-secondary text-foreground hover:bg-accent"
                        : "border-primary bg-primary text-primary-foreground"
                    }`}
                  >
                    <AppIcon
                      icon={poll.status === "open" ? SquareLock02Icon : SquareUnlock02Icon}
                      size={12}
                      animateOnHover={false}
                    />
                    <span>{poll.status === "open" ? "Close" : "Open"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={copyPollShareLink}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3.5 py-2 text-[11px] font-medium text-foreground transition hover:bg-accent"
                  >
                    <AppIcon
                      icon={copiedId === "poll-link" ? Tick02Icon : Copy01Icon}
                      size={12}
                      animateOnHover={false}
                    />
                    <span className="hidden sm:inline">
                      {copiedId === "poll-link" ? "Copied" : "Public Link"}
                    </span>
                  </button>
                  <Link
                    href={`/vote?poll=${encodeURIComponent(poll.slug)}&preview=1`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1.5 text-[11px] font-medium text-foreground transition hover:bg-accent"
                  >
                    <AppIcon icon={LinkSquare01Icon} size={12} animateOnHover={false} />
                    <span>Preview</span>
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={toggleHideAnswers}
                title={hideAnswers ? "Show live answers & results" : "Hide answers from screen"}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                  hideAnswers
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-secondary text-foreground hover:bg-accent"
                }`}
              >
                <AppIcon
                  icon={hideAnswers ? SquareLock02Icon : ViewIcon}
                  size={12}
                  animateOnHover={false}
                />
                <span className="hidden sm:inline">
                  {hideAnswers ? "Answers Hidden" : "Hide Answers"}
                </span>
              </button>
              <ThemeToggle />
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-5 pb-24 lg:p-8 lg:pb-24">
            <AnimatePresence mode="wait">
              {/* EMPTY STATE WHEN NO PROJECTS EXIST */}
              {!poll && polls.length === 0 && (
                <motion.div
                  key="empty-projects"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mx-auto my-12 max-w-md"
                >
                  <Card className="bg-card border-border p-8 text-center space-y-5">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border bg-secondary">
                      <AppIcon icon={Award01Icon} size={22} />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-2xl font-bold">Create your first project</h2>
                      <p className="text-xs text-muted-foreground">
                        You don&apos;t have any polls or forms yet. Spin up your first project to start adding questions and respondents.
                      </p>
                    </div>
                    <Button className="w-full" onClick={() => setNewPollModalOpen(true)}>
                      <AppIcon icon={PlusSignIcon} size={15} />
                      Create Project
                    </Button>
                  </Card>
                </motion.div>
              )}

              {/* TAB 1: DASHBOARD */}
              {tab === "overview" && overview && poll && (
                <motion.div
                  key={`overview-${poll.id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  className="space-y-8"
                >
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <KpiCard
                      delay={0}
                      label="Roster"
                      value={overview.total_participants}
                      sub="Assigned respondents"
                    />
                    <KpiCard
                      delay={0.04}
                      label="Submissions"
                      value={overview.total_submissions}
                      sub={`${overview.completion_percentage}% completed`}
                    />
                    <KpiCard
                      delay={0.08}
                      label="In Progress"
                      value={overview.in_progress_count}
                      sub={`${overview.not_started_count} not started yet`}
                    />
                    <KpiCard
                      delay={0.12}
                      label="MVP"
                      value={
                        hideAnswers
                          ? "Hidden"
                          : results?.wrapped_stats.most_nominated_member?.name ?? "—"
                      }
                      sub={
                        hideAnswers
                          ? "Click Hide Answers to reveal"
                          : results?.wrapped_stats.most_nominated_member
                          ? `${results.wrapped_stats.most_nominated_member.nominations} total votes`
                          : "Waiting for votes"
                      }
                    />
                  </div>

                  {/* Top 5 MVPs Leaderboard with Breakdown */}
                  {(results?.wrapped_stats.top_mvps?.length ?? 0) > 0 && (
                    <Card className="bg-card border-border">
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">Top 5 MVPs</CardTitle>
                            <CardDescription>
                              Click any MVP to see how many times they were voted and in which questions.
                            </CardDescription>
                          </div>
                          {hideAnswers && (
                            <Badge variant="outline" className="text-[11px]">
                              Names hidden
                            </Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {(results?.wrapped_stats.top_mvps ?? []).map((mvp, rankIdx) => {
                          const isExpanded = !hideAnswers && expandedMvpName === mvp.name;
                          return (
                            <div
                              key={mvp.name}
                              className="rounded-2xl border border-border bg-background/60 transition"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (hideAnswers) return;
                                  setExpandedMvpName(isExpanded ? null : mvp.name);
                                }}
                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs font-semibold">
                                    {rankIdx + 1}
                                  </span>
                                  <span
                                    className={`truncate text-sm font-medium ${
                                      hideAnswers ? "select-none blur-sm" : ""
                                    }`}
                                  >
                                    {hideAnswers ? "Hidden MVP" : mvp.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge variant="secondary" className="font-mono text-xs">
                                    {mvp.votes} {mvp.votes === 1 ? "vote" : "votes"}
                                  </Badge>
                                  {!hideAnswers && (
                                    <span className="text-xs text-muted-foreground">
                                      {isExpanded ? "Hide" : "Breakdown"}
                                    </span>
                                  )}
                                </div>
                              </button>
                              {isExpanded && mvp.breakdown.length > 0 && (
                                <div className="border-t border-border px-4 py-3 space-y-1.5">
                                  {mvp.breakdown.map((b) => (
                                    <div
                                      key={b.question_id}
                                      className="flex items-center justify-between gap-3 text-xs"
                                    >
                                      <span className="truncate text-muted-foreground">
                                        {b.question_title}
                                      </span>
                                      <span className="shrink-0 font-mono font-medium">
                                        {b.votes} {b.votes === 1 ? "vote" : "votes"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </CardContent>
                    </Card>
                  )}

                  {poll.identity_mode !== "full_anonymous" && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex rounded-full border border-border bg-secondary p-0.5 text-xs">
                          {(
                            [
                              { id: "all", label: "All", count: participants.length },
                              {
                                id: "completed",
                                label: "Done",
                                count: overview.completed_ballots,
                              },
                              {
                                id: "in_progress",
                                label: "In Process",
                                count: overview.in_progress_count,
                              },
                              {
                                id: "not_started",
                                label: "Not Started",
                                count: overview.not_started_count,
                              },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setStatusFilter(f.id)}
                              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                                statusFilter === f.id
                                  ? "bg-background text-foreground shadow-xs"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {f.label}
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[10px]">
                                {f.count}
                              </span>
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-2.5">
                          <div className="relative w-52">
                            <AppIcon
                              icon={Search01Icon}
                              size={14}
                              animateOnHover={false}
                              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                            />
                            <Input
                              type="text"
                              value={memberSearch}
                              onChange={(e) => setMemberSearch(e.target.value)}
                              placeholder="Search respondent..."
                              className="bg-card pl-9 text-xs"
                            />
                          </div>
                          <Button
                            variant="outline"
                            onClick={() => selectTab("participants")}
                          >
                            <AppIcon icon={PlusSignIcon} size={14} /> Add Respondent
                          </Button>
                        </div>
                      </div>

                      <Card className="bg-card border-border">
                        <CardContent className="p-0">
                          <Table>
                            <TableHeader>
                              <TableRow className="border-border">
                                <TableHead>Respondent</TableHead>
                                <TableHead>Invite Code</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Answered</TableHead>
                                <TableHead>PIN</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {filteredOverviewParticipants.map((p) => (
                                <TableRow
                                  key={p.id}
                                  onClick={() => handleInspectParticipant(p)}
                                  className="cursor-pointer border-border"
                                >
                                  <TableCell className="font-medium">
                                    {p.name}
                                    {poll.identity_mode === "identified_pin" &&
                                      p.voting_status === "completed" && (
                                        <span className="ml-2 text-[11px] text-muted-foreground">
                                          View responses →
                                        </span>
                                      )}
                                  </TableCell>
                                  <TableCell>
                                    <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                                      {p.invite_code}
                                    </span>
                                  </TableCell>
                                  <TableCell>
                                    <StatusBadge status={p.voting_status} />
                                  </TableCell>
                                  <TableCell className="font-mono text-xs text-muted-foreground">
                                    {p.answered_count ?? 0}/{p.total_questions ?? questions.length}
                                  </TableCell>
                                  <TableCell className="font-mono text-xs text-muted-foreground">
                                    {p.pin_display}
                                  </TableCell>
                                  <TableCell
                                    className="text-right"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => copyInviteLink(p)}
                                    >
                                      <AppIcon
                                        icon={copiedId === p.id ? Tick02Icon : Copy01Icon}
                                        size={14}
                                      />
                                      {copiedId === p.id ? "Copied" : "Invite"}
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </CardContent>
                      </Card>
                    </div>
                  )}
                </motion.div>
              )}

              {/* TAB 2: RESPONDENTS */}
              {tab === "participants" && poll && (
                <motion.div
                  key="tab-participants"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  className="space-y-6"
                >
                  <Card className="bg-card border-border">
                    <CardHeader>
                      <CardTitle className="text-base">
                        Add Respondent to {poll.title}
                      </CardTitle>
                      <CardDescription>
                        {poll.identity_mode === "full_anonymous"
                          ? "This poll is currently set to Fully Anonymous. Switch Identity Mode in Settings or Form Builder to require roster verification."
                          : "Each respondent receives a unique invite link and 4-digit PIN. Click any completed row to inspect their responses."}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <form onSubmit={handleAddParticipant} className="flex flex-wrap gap-3">
                        <Input
                          type="text"
                          value={newMemberName}
                          onChange={(e) => setNewMemberName(e.target.value)}
                          placeholder="Full name (e.g. Jordan Lee)"
                          className="flex-1 min-w-[200px]"
                        />
                        <Input
                          type="email"
                          value={newMemberEmail}
                          onChange={(e) => setNewMemberEmail(e.target.value)}
                          placeholder="Email (optional)"
                          className="flex-1 min-w-[180px]"
                        />
                        <Input
                          type="tel"
                          value={newMemberPhone}
                          onChange={(e) => setNewMemberPhone(e.target.value)}
                          placeholder="Phone (optional)"
                          className="flex-1 min-w-[160px]"
                        />
                        <Button type="submit">
                          <AppIcon icon={PlusSignIcon} size={15} /> Add Respondent
                        </Button>
                      </form>

                      <div className="space-y-2 border-t border-border pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-foreground">Custom Invite Message</span>
                          <span className="text-[11px] text-muted-foreground">
                            Type <kbd className="rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">{"{"}</kbd> to insert a variable · Backspace deletes the full chip
                          </span>
                        </div>

                        <TokenTemplateInput
                          value={inviteTemplate}
                          onChange={(next) => {
                            setInviteTemplate(next);
                            window.localStorage.setItem("pulse_invite_template", next);
                          }}
                          tokens={[
                            {
                              token: "{name}",
                              label: "name",
                              preview: participants[0]?.name ?? "Grace Adebayo",
                            },
                            {
                              token: "{poll}",
                              label: "poll",
                              preview: poll.title,
                            },
                            {
                              token: "{link}",
                              label: "link",
                              preview: `/vote?code=${participants[0]?.invite_code ?? "GRACE26"}`,
                            },
                            {
                              token: "{pin}",
                              label: "pin",
                              preview: participants[0]?.pin_display ?? "1024",
                            },
                            {
                              token: "{code}",
                              label: "code",
                              preview: participants[0]?.invite_code ?? "GRACE26",
                            },
                          ]}
                        />

                        {participants[0] && (
                          <div className="rounded-2xl border border-border bg-background/70 px-3.5 py-2.5 text-xs">
                            <span className="font-medium text-muted-foreground">
                              Preview ({participants[0].name}):{" "}
                            </span>
                            <span className="text-foreground break-words">
                              {inviteTemplate
                                .replace(/\{name\}/gi, participants[0].name)
                                .replace(/\{poll\}/gi, poll.title)
                                .replace(
                                  /\{link\}/gi,
                                  `${typeof window !== "undefined" ? window.location.origin : ""}/vote?code=${participants[0].invite_code}`
                                )
                                .replace(/\{pin\}/gi, participants[0].pin_display)
                                .replace(/\{code\}/gi, participants[0].invite_code)}
                            </span>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="bg-card border-border">
                    <CardHeader className="flex flex-col gap-3 border-b border-border py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-base">
                          Roster ({filteredOverviewParticipants.length})
                        </CardTitle>
                        <CardDescription>
                          Search by name or invite code.
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-56">
                          <AppIcon
                            icon={Search01Icon}
                            size={14}
                            animateOnHover={false}
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                          />
                          <Input
                            type="text"
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Search respondents..."
                            className="bg-background pl-9 text-xs"
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setImportRawText("");
                            setImportModalType("respondents");
                          }}
                        >
                          <AppIcon icon={PlusSignIcon} size={13} /> Import
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button type="button" variant="outline" size="sm">
                              <AppIcon icon={Download01Icon} size={13} /> Export
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <a href={`/api/admin/export?pollId=${poll.id}&type=respondents&format=csv`}>
                                Export CSV
                              </a>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <a href={`/api/admin/export?pollId=${poll.id}&type=respondents&format=json`}>
                                Export JSON
                              </a>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        {participants.some((p) => p.voting_status !== "not_started") && (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={handleResetAllVotes}
                          >
                            <AppIcon icon={RefreshIcon} size={13} /> Reset All Votes
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableHeader>
                          <TableRow className="border-border">
                            <TableHead>Name</TableHead>
                            <TableHead>Email</TableHead>
                            <TableHead>Invite Code</TableHead>
                            <TableHead>PIN</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredOverviewParticipants.map((p) => (
                            <TableRow
                              key={p.id}
                              onClick={() => handleInspectParticipant(p)}
                              className="cursor-pointer border-border"
                            >
                              <TableCell className="font-medium">{p.name}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {p.email || "—"}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-muted-foreground">
                                {p.invite_code}
                              </TableCell>
                              <TableCell className="font-mono text-xs">{p.pin_display}</TableCell>
                              <TableCell>
                                <StatusBadge status={p.voting_status} />
                              </TableCell>
                              <TableCell
                                className="text-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex justify-end gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => copyInviteLink(p)}
                                  >
                                    <AppIcon icon={Copy01Icon} size={13} /> Invite
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleRegeneratePin(p.id)}
                                  >
                                    <AppIcon icon={RefreshIcon} size={13} /> PIN
                                  </Button>
                                  {p.voting_status !== "not_started" && (
                                    <Button
                                      type="button"
                                      variant="destructive"
                                      size="sm"
                                      onClick={() => handleResetParticipantVote(p)}
                                    >
                                      <AppIcon icon={RefreshIcon} size={13} /> Reset Vote
                                    </Button>
                                  )}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label="More actions"
                                      >
                                        <AppIcon icon={More01Icon} size={14} />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem
                                        onSelect={() => {
                                          setEditingParticipant(p);
                                          setEditMemberName(p.name);
                                          setEditMemberEmail(p.email ?? "");
                                          setEditMemberPhone(p.phone ?? "");
                                        }}
                                      >
                                        <AppIcon icon={PencilEdit02Icon} size={14} />
                                        Edit
                                      </DropdownMenuItem>
                                      {p.email && (
                                        <DropdownMenuItem
                                          onSelect={() => handleSendInviteEmail(p)}
                                        >
                                          <AppIcon icon={LinkSquare01Icon} size={14} />
                                          Send Invite Email
                                        </DropdownMenuItem>
                                      )}
                                      {p.voting_status !== "not_started" && (
                                        <DropdownMenuItem
                                          variant="destructive"
                                          onSelect={() => handleResetParticipantVote(p)}
                                        >
                                          <AppIcon icon={RefreshIcon} size={14} />
                                          Reset Vote
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuItem
                                        variant="destructive"
                                        onSelect={() => handleDeleteParticipant(p.id, p.name)}
                                      >
                                        <AppIcon icon={Delete02Icon} size={14} />
                                        Delete
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {/* TAB 3: FORM BUILDER */}
              {tab === "builder" && poll && (
                <motion.div
                  key={`builder-${poll.id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                >
                  <FormBuilder
                    poll={poll}
                    questions={questions}
                    participantsCount={participants.length}
                    onRefresh={() => fetchOverview(poll.id)}
                  />
                </motion.div>
              )}

              {/* TAB 4: RESULTS */}
              {tab === "results" && poll && (
                <motion.div
                  key="tab-results"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  className="space-y-6"
                >
                  {results && (() => {
                      const qFilter = resultsSearch.trim().toLowerCase();
                      const filteredQuestions = results.questions.filter(
                        (q) =>
                          !qFilter ||
                          q.title.toLowerCase().includes(qFilter) ||
                          (!hideAnswers &&
                            q.winners.some((w) => w.label.toLowerCase().includes(qFilter)))
                      );

                      return (
                        <div className="space-y-5">
                          {/* Top Header + Export */}
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2.5">
                                <h2 className="font-display text-2xl font-bold">
                                  Results &amp; Responses
                                </h2>
                                {lastSyncedAt && (
                                  <span className="text-[11px] font-mono text-muted-foreground">
                                    Last synced{" "}
                                    {lastSyncedAt.toLocaleTimeString([], {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      second: "2-digit",
                                    })}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Real-time tallies, leaders, and individual ballots.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="outline" size="sm">
                                    <AppIcon icon={Download01Icon} size={14} /> Export
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem asChild>
                                    <a href={`/api/admin/export?pollId=${poll.id}&type=results&format=csv`}>
                                      Results Summary (CSV)
                                    </a>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem asChild>
                                    <a href={`/api/admin/export?pollId=${poll.id}&type=results&format=json`}>
                                      Results Summary (JSON)
                                    </a>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem asChild>
                                    <a href={`/api/admin/export?pollId=${poll.id}&type=submissions&format=csv`}>
                                      Individual Ballots (CSV)
                                    </a>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem asChild>
                                    <a href={`/api/admin/export?pollId=${poll.id}&type=submissions&format=json`}>
                                      Individual Ballots (JSON)
                                    </a>
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <Link href={`/ceremony?poll=${poll.slug}`} target="_blank">
                                <Button size="sm">
                                  <AppIcon icon={LinkSquare01Icon} size={14} /> Presentation
                                </Button>
                              </Link>
                            </div>
                          </div>

                          {/* Compact KPI Strip */}
                          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                            <Card className="bg-card border-border p-4">
                              <p className="text-[11px] text-muted-foreground">Completed</p>
                              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                                {results.overview.total_submissions}
                              </p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {results.overview.completion_percentage}% of roster
                              </p>
                            </Card>
                            <Card className="bg-card border-border p-4">
                              <p className="text-[11px] text-muted-foreground">In Progress</p>
                              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                                {overview?.in_progress_count ?? 0}
                              </p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                Active live drafts
                              </p>
                            </Card>
                            <Card className="bg-card border-border p-4">
                              <p className="text-[11px] text-muted-foreground">Total Votes Cast</p>
                              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                                {results.wrapped_stats.total_answers_cast}
                              </p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                Across {results.questions.length} questions
                              </p>
                            </Card>
                            <Card className="bg-card border-border p-4">
                              <p className="text-[11px] text-muted-foreground">MVP (Most Voted)</p>
                              <p className="mt-1 truncate font-display text-lg font-bold">
                                {hideAnswers
                                  ? "Hidden"
                                  : results.wrapped_stats.most_nominated_member?.name ?? "—"}
                              </p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {hideAnswers
                                  ? "MVPs & answers hidden"
                                  : results.wrapped_stats.most_nominated_member
                                    ? `${results.wrapped_stats.most_nominated_member.nominations} total votes`
                                    : "Waiting for votes"}
                              </p>
                            </Card>
                          </div>

                          {/* Top 5 MVPs with Breakdown */}
                          {(results.wrapped_stats.top_mvps?.length ?? 0) > 0 && (
                            <Card className="bg-card border-border">
                              <CardHeader className="pb-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <CardTitle className="text-base">Top 5 MVPs</CardTitle>
                                    <CardDescription>
                                      Breakdown of total votes and where each MVP was voted.
                                    </CardDescription>
                                  </div>
                                  {hideAnswers && (
                                    <Badge variant="outline" className="text-[11px]">
                                      Hidden
                                    </Badge>
                                  )}
                                </div>
                              </CardHeader>
                              <CardContent className="space-y-2">
                                {(results.wrapped_stats.top_mvps ?? []).map((mvp, rankIdx) => {
                                  const isExpanded = !hideAnswers && expandedMvpName === mvp.name;
                                  return (
                                    <div
                                      key={mvp.name}
                                      className="rounded-2xl border border-border bg-background/60 transition"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (hideAnswers) return;
                                          setExpandedMvpName(isExpanded ? null : mvp.name);
                                        }}
                                        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
                                      >
                                        <div className="flex items-center gap-3 min-w-0">
                                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs font-semibold">
                                            {rankIdx + 1}
                                          </span>
                                          <span
                                            className={`truncate text-sm font-medium ${
                                              hideAnswers ? "select-none blur-sm" : ""
                                            }`}
                                          >
                                            {hideAnswers ? "Hidden MVP" : mvp.name}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                          <Badge variant="secondary" className="font-mono text-xs">
                                            {mvp.votes} {mvp.votes === 1 ? "vote" : "votes"}
                                          </Badge>
                                          {!hideAnswers && (
                                            <span className="text-xs text-muted-foreground">
                                              {isExpanded ? "Hide" : "Breakdown"}
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                      {isExpanded && mvp.breakdown.length > 0 && (
                                        <div className="border-t border-border px-4 py-3 space-y-1.5">
                                          {mvp.breakdown.map((b) => (
                                            <div
                                              key={b.question_id}
                                              className="flex items-center justify-between gap-3 text-xs"
                                            >
                                              <span className="truncate text-muted-foreground">
                                                {b.question_title}
                                              </span>
                                              <span className="shrink-0 font-mono font-medium">
                                                {b.votes} {b.votes === 1 ? "vote" : "votes"}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </CardContent>
                            </Card>
                          )}

                          {/* Sub-view Switcher & Search */}
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="inline-flex rounded-full border border-border bg-background p-1">
                              <button
                                type="button"
                                onClick={() => setResultsView("standings")}
                                className={`rounded-full px-4 py-2 text-xs font-medium transition ${
                                  resultsView === "standings"
                                    ? "bg-primary text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Question Standings ({results.questions.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setResultsView("submissions")}
                                className={`rounded-full px-4 py-2 text-xs font-medium transition ${
                                  resultsView === "submissions"
                                    ? "bg-primary text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Individual Ballots ({submissions.length})
                              </button>
                            </div>

                            {resultsView === "standings" && (
                              <Input
                                type="text"
                                value={resultsSearch}
                                onChange={(e) => setResultsSearch(e.target.value)}
                                placeholder="Filter questions or leaders..."
                                className="w-full bg-background text-xs sm:w-64"
                              />
                            )}
                          </div>

                          {resultsView === "standings" ? (
                            <div className="grid gap-4 md:grid-cols-2">
                              {filteredQuestions.map((q) => {
                                const nonZero = q.standings.filter((s) => s.votes > 0);
                                const zeroCount = q.standings.length - nonZero.length;
                                const showAll = Boolean(expandedZeroIds[q.question_id]);
                                const visibleStandings = showAll ? q.standings : nonZero;

                                return (
                                  <Card
                                    key={q.question_id}
                                    className="flex flex-col justify-between bg-card border-border"
                                  >
                                    <CardHeader className="pb-3">
                                      <div className="flex items-start justify-between gap-2">
                                        <CardTitle className="text-base leading-snug">
                                          {q.title}
                                        </CardTitle>
                                        <Badge variant="outline" className="shrink-0 text-[10px]">
                                          {q.total_responses} {q.total_responses === 1 ? "vote" : "votes"}
                                        </Badge>
                                      </div>

                                      {!hideAnswers && q.winners.length > 0 && (
                                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-background/70 px-3 py-2">
                                          <Badge variant="secondary" className="text-[10px]">
                                            {q.is_tie ? "Tie" : "Leader"}
                                          </Badge>
                                          <span className="text-xs font-semibold text-foreground">
                                            {q.winners.map((w) => w.label).join(" & ")}
                                          </span>
                                          <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                                            {q.winners[0].percentage}%
                                          </span>
                                        </div>
                                      )}

                                      {!hideAnswers && q.average_rating !== null && (
                                        <CardDescription className="pt-1">
                                          Average rating: {q.average_rating} / 5
                                        </CardDescription>
                                      )}
                                    </CardHeader>

                                    <CardContent className="space-y-3">
                                      {hideAnswers ? (
                                        <div className="rounded-2xl border border-border bg-background/60 px-3 py-3 text-xs text-muted-foreground">
                                          Answers hidden — {q.total_responses}{" "}
                                          {q.total_responses === 1 ? "vote" : "votes"} recorded.
                                        </div>
                                      ) : q.standings.length > 0 && nonZero.length === 0 && !showAll ? (
                                        <p className="text-xs text-muted-foreground">
                                          No votes cast yet.
                                        </p>
                                      ) : (
                                        <div className="space-y-2.5">
                                          {visibleStandings.map((s) => (
                                            <div key={s.option_id} className="space-y-1">
                                              <div className="flex items-center justify-between text-xs">
                                                <span className="truncate pr-2 font-medium">
                                                  {s.label}
                                                </span>
                                                <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                                                  {s.votes} ({s.percentage}%)
                                                </span>
                                              </div>
                                              <Progress value={s.percentage} className="h-1.5" />
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      {!hideAnswers && zeroCount > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedZeroIds((prev) => ({
                                              ...prev,
                                              [q.question_id]: !showAll,
                                            }))
                                          }
                                          className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground"
                                        >
                                          {showAll
                                            ? "Hide 0-vote options"
                                            : `+ Show ${zeroCount} with 0 votes`}
                                        </button>
                                      )}

                                      {!hideAnswers && q.text_responses.length > 0 && (
                                        <div className="max-h-48 space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
                                          {q.text_responses.map((tr) => (
                                            <div
                                              key={tr.submission_id}
                                              className="rounded-2xl border border-border bg-background p-3 text-xs"
                                            >
                                              <p className="text-foreground">
                                                &ldquo;{tr.text}&rdquo;
                                              </p>
                                              <p className="mt-1 text-[11px] text-muted-foreground">
                                                — {tr.respondent}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </CardContent>
                                  </Card>
                                );
                              })}
                            </div>
                          ) : submissions.length === 0 ? (
                            <Card className="bg-card border-border p-10 text-center text-xs text-muted-foreground">
                              No submissions or active drafts yet.
                            </Card>
                          ) : (
                            <Card className="bg-card border-border overflow-hidden">
                              <CardContent className="p-0">
                                <Table>
                                  <TableHeader>
                                    <TableRow className="border-border">
                                      <TableHead>Respondent</TableHead>
                                      <TableHead>Status</TableHead>
                                      <TableHead>Answered</TableHead>
                                      <TableHead>Updated</TableHead>
                                      <TableHead className="text-right">Inspect</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {submissions.map((sub) => {
                                      const answered = sub.answers.filter(
                                        (a) => a.display_value !== "—"
                                      ).length;
                                      return (
                                        <TableRow
                                          key={sub.id}
                                          onClick={() => {
                                            setInspectTitle(
                                              sub.participant_name ?? "Anonymous Submission"
                                            );
                                            setInspectedSubmission(sub);
                                          }}
                                          className="cursor-pointer border-border"
                                        >
                                          <TableCell className="font-medium">
                                            {sub.participant_name ?? "Anonymous"}
                                          </TableCell>
                                          <TableCell>
                                            <Badge
                                              variant={
                                                sub.status === "in_progress"
                                                  ? "outline"
                                                  : "secondary"
                                              }
                                              className="gap-1.5 text-[11px]"
                                            >
                                              {sub.status === "in_progress" && (
                                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                              )}
                                              {sub.status === "in_progress"
                                                ? "In Progress"
                                                : "Submitted"}
                                            </Badge>
                                          </TableCell>
                                          <TableCell className="font-mono text-xs text-muted-foreground">
                                            {answered}/{sub.answers.length}
                                          </TableCell>
                                          <TableCell className="font-mono text-xs text-muted-foreground">
                                            {new Date(sub.submitted_at).toLocaleString()}
                                          </TableCell>
                                          <TableCell className="text-right text-xs text-muted-foreground">
                                            Inspect →
                                          </TableCell>
                                        </TableRow>
                                      );
                                    })}
                                  </TableBody>
                                </Table>
                              </CardContent>
                            </Card>
                          )}
                        </div>
                      );
                    })()}
                </motion.div>
              )}

              {/* TAB 5: PRESENTATION STUDIO */}
              {tab === "presentation" && poll && (
                <motion.div
                  key="tab-presentation"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                >
                  <PresentationStudio
                    poll={poll}
                    questions={questions}
                    onSaved={() => fetchOverview(poll.id)}
                    onLaunchCeremony={handleLaunchCeremony}
                    onToast={(title, description) =>
                      pushToast({ title, description })
                    }
                  />
                </motion.div>
              )}

              {/* TAB 6: SETTINGS */}
              {tab === "settings" && poll && (
                <motion.div
                  key="tab-settings"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 32 }}
                  className="max-w-2xl space-y-6"
                >
                  <Card className="bg-card border-border">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <AppIcon icon={Settings01Icon} size={16} />
                        <CardTitle className="text-base">Poll & Form Configuration</CardTitle>
                      </div>
                      <CardDescription>
                        Customize branding, copy, and anonymity behavior for{" "}
                        <span className="font-mono text-foreground">/vote?poll={poll.slug}</span>.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={handleSaveSettings} className="space-y-4">
                        <div>
                          <label className="text-xs text-muted-foreground">Title</label>
                          <Input
                            value={settingsDraft.title ?? ""}
                            onChange={(e) =>
                              setSettingsDraft((s) => ({ ...s, title: e.target.value }))
                            }
                            className="mt-1"
                          />
                        </div>

                        <div>
                          <label className="text-xs text-muted-foreground">Description</label>
                          <Input
                            value={settingsDraft.description ?? ""}
                            onChange={(e) =>
                              setSettingsDraft((s) => ({ ...s, description: e.target.value }))
                            }
                            className="mt-1"
                          />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="text-xs text-muted-foreground">Completion Headline</label>
                            <Input
                              value={settingsDraft.completion_headline ?? ""}
                              onChange={(e) =>
                                setSettingsDraft((s) => ({
                                  ...s,
                                  completion_headline: e.target.value,
                                }))
                              }
                              className="mt-1"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground">Completion Message</label>
                            <Input
                              value={settingsDraft.completion_message ?? ""}
                              onChange={(e) =>
                                setSettingsDraft((s) => ({
                                  ...s,
                                  completion_message: e.target.value,
                                }))
                              }
                              className="mt-1"
                            />
                          </div>
                        </div>

                        <div className="space-y-2 border-t border-border pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-foreground">
                              Public Link Share Message
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              Type <kbd className="rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">{"{"}</kbd> for variables
                            </span>
                          </div>
                          <TokenTemplateInput
                            value={publicLinkTemplate}
                            onChange={(next) => {
                              setPublicLinkTemplate(next);
                              window.localStorage.setItem("forma_public_link_template", next);
                            }}
                            tokens={[
                              {
                                token: "{poll}",
                                label: "poll",
                                preview: poll.title,
                              },
                              {
                                token: "{link}",
                                label: "link",
                                preview: `/vote?poll=${poll.slug}`,
                              },
                            ]}
                            placeholder="You're invited to {poll}! Open here: {link}"
                          />
                        </div>

                        <div>
                          <label className="text-xs text-muted-foreground">
                            Identity & Anonymity Mode
                          </label>
                          <Select
                            value={settingsDraft.identity_mode ?? "identified_pin"}
                            onValueChange={(val) =>
                              setSettingsDraft((s) => ({
                                ...s,
                                identity_mode: val as IdentityMode,
                              }))
                            }
                            className="mt-1.5"
                            options={[
                              {
                                value: "identified_pin",
                                label: "Identified (Name + PIN, responses linked to member)",
                              },
                              {
                                value: "hybrid_unlinked",
                                label: "Verified Secret Ballot (Name + PIN, responses unlinked)",
                              },
                              {
                                value: "full_anonymous",
                                label: "Fully Anonymous (Open link, no name or PIN required)",
                              },
                            ]}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                          <Button type="submit">
                            {settingsSaved ? "Saved!" : "Save Settings"}
                          </Button>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleResetAllVotes}
                            >
                              <AppIcon icon={RefreshIcon} size={14} /> Reset All Votes
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={handleDeletePoll}
                            >
                              <AppIcon icon={Delete02Icon} size={14} /> Delete Poll
                            </Button>
                          </div>
                        </div>
                      </form>
                    </CardContent>
                  </Card>

                  <Card className="bg-card border-border">
                    <CardHeader>
                      <CardTitle className="text-base">Import &amp; Export Data</CardTitle>
                      <CardDescription>
                        Back up or bulk-import respondents, form questions, results, and individual ballots.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-2xl border border-border bg-background p-4">
                        <div>
                          <p className="text-xs font-semibold text-foreground">Respondents Roster</p>
                          <p className="text-[11px] text-muted-foreground">
                            {participants.length} people · CSV or JSON
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setImportRawText("");
                              setImportModalType("respondents");
                            }}
                          >
                            Import
                          </Button>
                          <a href={`/api/admin/export?pollId=${poll.id}&type=respondents&format=csv`}>
                            <Button type="button" variant="secondary" size="sm">
                              CSV
                            </Button>
                          </a>
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-2xl border border-border bg-background p-4">
                        <div>
                          <p className="text-xs font-semibold text-foreground">Questions &amp; Options</p>
                          <p className="text-[11px] text-muted-foreground">
                            {questions.length} questions · JSON or CSV
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setImportRawText("");
                              setImportModalType("questions");
                            }}
                          >
                            Import
                          </Button>
                          <a href={`/api/admin/export?pollId=${poll.id}&type=questions&format=json`}>
                            <Button type="button" variant="secondary" size="sm">
                              JSON
                            </Button>
                          </a>
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-2xl border border-border bg-background p-4">
                        <div>
                          <p className="text-xs font-semibold text-foreground">Aggregated Results</p>
                          <p className="text-[11px] text-muted-foreground">
                            Standings &amp; percentages
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <a href={`/api/admin/export?pollId=${poll.id}&type=results&format=csv`}>
                            <Button type="button" variant="secondary" size="sm">
                              CSV
                            </Button>
                          </a>
                          <a href={`/api/admin/export?pollId=${poll.id}&type=results&format=json`}>
                            <Button type="button" variant="secondary" size="sm">
                              JSON
                            </Button>
                          </a>
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-2xl border border-border bg-background p-4">
                        <div>
                          <p className="text-xs font-semibold text-foreground">Individual Ballots</p>
                          <p className="text-[11px] text-muted-foreground">
                            {submissions.length} ballots &amp; drafts
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <a href={`/api/admin/export?pollId=${poll.id}&type=submissions&format=csv`}>
                            <Button type="button" variant="secondary" size="sm">
                              CSV
                            </Button>
                          </a>
                          <a href={`/api/admin/export?pollId=${poll.id}&type=submissions&format=json`}>
                            <Button type="button" variant="secondary" size="sm">
                              JSON
                            </Button>
                          </a>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>
      </div>

      <AdminAiDock
        pollId={poll?.id}
        pollTitle={poll?.title}
        onMutated={async () => {
          const targetId = activePollIdRef.current;
          await fetchOverview(targetId);
          if (targetId) await fetchResults(targetId);
        }}
      />

      {/* Cmd+F Command Palette */}
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        items={commandItems}
      />

      {/* shadcn Confirmation Dialog */}
      <ConfirmDialog
        open={confirmState.open}
        onOpenChange={(open) => setConfirmState((s) => ({ ...s, open }))}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        destructive={confirmState.destructive}
        infoOnly={confirmState.infoOnly}
        onConfirm={confirmState.onConfirm}
      />

      {/* shadcn Toast Viewport with Undo */}
      <ToastViewport
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* New Poll Modal */}
      <AnimatePresence>
        {newPollModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
            onClick={() => setNewPollModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              className="w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <Card className="bg-card border-border">
                <CardHeader>
                  <CardTitle>Create New Poll or Form</CardTitle>
                  <CardDescription>
                    Spin up an independent poll, awards ballot, or anonymous survey.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreatePoll} className="space-y-4">
                    <div>
                      <label className="text-xs text-muted-foreground">Title</label>
                      <Input
                        value={newPollTitle}
                        onChange={(e) => setNewPollTitle(e.target.value)}
                        placeholder="e.g. Q4 Team Retrospective"
                        className="mt-1"
                        autoFocus
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">Description</label>
                      <Input
                        value={newPollDesc}
                        onChange={(e) => setNewPollDesc(e.target.value)}
                        placeholder="Optional subtitle"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">Identity Mode</label>
                      <Select
                        value={newPollMode}
                        onValueChange={(val) => setNewPollMode(val as IdentityMode)}
                        className="mt-1.5"
                        options={[
                          { value: "identified_pin", label: "Identified (Name + PIN)" },
                          {
                            value: "hybrid_unlinked",
                            label: "Verified Secret Ballot (Unlinked)",
                          },
                          { value: "full_anonymous", label: "Fully Anonymous (Open Link)" },
                        ]}
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setNewPollModalOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit">Create Poll</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Account Settings Modal */}
      <AnimatePresence>
        {accountModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
            onClick={() => setAccountModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              className="w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <Card className="bg-card border-border">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-lg">Account Settings</CardTitle>
                    <CardDescription>
                      Update your profile, username, and password.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setAccountModalOpen(false)}
                  >
                    <AppIcon icon={Cancel01Icon} size={16} />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-6">
                  <form onSubmit={handleUpdateProfile} className="space-y-3">
                    <p className="text-xs font-semibold text-foreground">Profile</p>
                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">Full Name</label>
                      <Input
                        value={acctName}
                        onChange={(e) => setAcctName(e.target.value)}
                        placeholder="Your name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">Username</label>
                      <Input
                        value={acctUsername}
                        onChange={(e) => setAcctUsername(e.target.value)}
                        placeholder="username"
                      />
                    </div>
                    {displayUser.email && (
                      <div className="space-y-1.5">
                        <label className="text-xs text-muted-foreground">Email</label>
                        <Input value={displayUser.email} disabled className="opacity-70" />
                      </div>
                    )}
                    <Button
                      type="submit"
                      size="sm"
                      disabled={acctSavingProfile || !acctName.trim()}
                    >
                      {acctSavingProfile ? "Saving..." : "Save Profile"}
                    </Button>
                  </form>

                  <form
                    onSubmit={handleChangePassword}
                    className="space-y-3 border-t border-border pt-4"
                  >
                    <p className="text-xs font-semibold text-foreground">Change Password</p>
                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">Current Password</label>
                      <Input
                        type="password"
                        value={acctCurrentPassword}
                        onChange={(e) => setAcctCurrentPassword(e.target.value)}
                        placeholder="Current password"
                        autoComplete="current-password"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-muted-foreground">New Password</label>
                      <Input
                        type="password"
                        value={acctNewPassword}
                        onChange={(e) => setAcctNewPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        autoComplete="new-password"
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      disabled={acctSavingPassword || !acctCurrentPassword || acctNewPassword.length < 8}
                    >
                      {acctSavingPassword ? "Updating..." : "Update Password"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Import Data Modal */}
      <AnimatePresence>
        {importModalType && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
            onClick={() => setImportModalType(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              className="w-full max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <Card className="bg-card border-border">
                <CardHeader>
                  <CardTitle className="text-lg">
                    {importModalType === "respondents"
                      ? "Import Respondents"
                      : "Import Questions"}
                  </CardTitle>
                  <CardDescription>
                    {importModalType === "respondents"
                      ? "Upload a CSV/JSON file or paste one name per line (or Name, Email, Phone CSV)."
                      : "Upload an exported questions JSON/CSV file or paste one question title per line."}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleRunImport} className="space-y-4">
                    <div>
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-secondary px-4 py-2 text-xs font-medium text-foreground transition hover:bg-accent">
                        <input
                          type="file"
                          accept=".csv,.json,.txt"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result === "string") {
                                setImportRawText(reader.result);
                              }
                            };
                            reader.readAsText(file);
                          }}
                        />
                        Choose CSV / JSON / TXT file
                      </label>
                    </div>
                    <Textarea
                      rows={7}
                      value={importRawText}
                      onChange={(e) => setImportRawText(e.target.value)}
                      placeholder={
                        importModalType === "respondents"
                          ? "Axel\nDalmand, dalmand@example.com, +15550101\nEsthér"
                          : "Prayer warrior\nBible wikipedia\nThe Consistency award"
                      }
                      className="font-mono text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setImportModalType(null)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" disabled={importing || !importRawText.trim()}>
                        {importing ? "Importing..." : "Import Now"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Respondent Modal */}
      <AnimatePresence>
        {editingParticipant && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
            onClick={() => setEditingParticipant(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              className="w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <Card className="bg-card border-border">
                <CardHeader>
                  <CardTitle className="text-lg">Edit Respondent</CardTitle>
                  <CardDescription>
                    Update name, email, or phone number without changing their invite code or PIN.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleUpdateParticipant} className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Name</label>
                      <Input
                        value={editMemberName}
                        onChange={(e) => setEditMemberName(e.target.value)}
                        placeholder="Respondent name"
                        autoFocus
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        Email (optional)
                      </label>
                      <Input
                        type="email"
                        value={editMemberEmail}
                        onChange={(e) => setEditMemberEmail(e.target.value)}
                        placeholder="name@example.com"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        Phone number (optional)
                      </label>
                      <Input
                        type="tel"
                        value={editMemberPhone}
                        onChange={(e) => setEditMemberPhone(e.target.value)}
                        placeholder="+1 555 012 3456"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEditingParticipant(null)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" disabled={editSaving || !editMemberName.trim()}>
                        {editSaving ? "Saving..." : "Save Changes"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Individual Response Inspector Modal */}
      <AnimatePresence>
        {(inspectedSubmission || inspectLoading) && (() => {
          const allAnswers = inspectedSubmission?.answers ?? [];
          const answeredCount = allAnswers.filter((a) => a.display_value !== "—").length;
          const totalCount = allAnswers.length;
          const progressPct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;
          const qSearch = inspectSearch.trim().toLowerCase();
          const filteredAnswers = allAnswers
            .map((ans, idx) => ({ ans, idx }))
            .filter(({ ans }) => {
              const isAnswered = ans.display_value !== "—";
              if (inspectFilter === "answered" && !isAnswered) return false;
              if (inspectFilter === "unanswered" && isAnswered) return false;
              if (!qSearch) return true;
              return (
                ans.question_title.toLowerCase().includes(qSearch) ||
                ans.display_value.toLowerCase().includes(qSearch)
              );
            });
          const initials = (inspectTitle || "A")
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() ?? "")
            .join("");

          const closeInspector = () => {
            setInspectedSubmission(null);
            setInspectLoading(false);
            setInspectFilter("all");
            setInspectSearch("");
          };

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
              onClick={closeInspector}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
                className="w-full max-w-4xl"
                onClick={(e) => e.stopPropagation()}
              >
                <Card className="flex max-h-[86vh] flex-col overflow-hidden bg-card border-border shadow-2xl">
                  <CardHeader className="space-y-4 border-b border-border pb-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-display text-sm font-bold text-foreground">
                          {initials}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <CardTitle className="text-lg">{inspectTitle}</CardTitle>
                            {inspectedSubmission && (
                              <Badge
                                variant={
                                  inspectedSubmission.status === "in_progress"
                                    ? "outline"
                                    : "secondary"
                                }
                                className="gap-1.5 text-[11px]"
                              >
                                {inspectedSubmission.status === "in_progress" && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                )}
                                {inspectedSubmission.status === "in_progress"
                                  ? "Live Draft"
                                  : "Submitted"}
                              </Badge>
                            )}
                          </div>
                          <CardDescription className="mt-0.5 text-xs">
                            {inspectedSubmission
                              ? inspectedSubmission.status === "in_progress"
                                ? `Last active ${new Date(inspectedSubmission.submitted_at).toLocaleString()}`
                                : `Completed ${new Date(inspectedSubmission.submitted_at).toLocaleString()}`
                              : "Loading response..."}
                          </CardDescription>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {inspectedSubmission?.participant_id && (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              const target = participants.find(
                                (p) => p.id === inspectedSubmission.participant_id
                              );
                              if (target) {
                                closeInspector();
                                handleResetParticipantVote(target);
                              }
                            }}
                            className="gap-1.5 text-xs"
                          >
                            <AppIcon icon={RefreshIcon} size={13} />
                            Reset Vote
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant={hideAnswers ? "default" : "outline"}
                          size="sm"
                          onClick={toggleHideAnswers}
                          className="gap-1.5 text-xs"
                        >
                          <AppIcon icon={hideAnswers ? SquareLock02Icon : ViewIcon} size={13} />
                          {hideAnswers ? "Reveal" : "Hide"}
                        </Button>
                        <Button variant="ghost" size="icon" onClick={closeInspector}>
                          <AppIcon icon={Cancel01Icon} size={16} />
                        </Button>
                      </div>
                    </div>

                    {!inspectLoading && inspectedSubmission && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-3">
                          <Progress value={progressPct} className="h-1.5 flex-1" />
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            {answeredCount}/{totalCount} answered ({progressPct}%)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex rounded-full border border-border bg-background p-1">
                            {(
                              [
                                { id: "all", label: `All (${totalCount})` },
                                { id: "answered", label: `Answered (${answeredCount})` },
                                {
                                  id: "unanswered",
                                  label: `Pending (${totalCount - answeredCount})`,
                                },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setInspectFilter(tab.id)}
                                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                                  inspectFilter === tab.id
                                    ? "bg-primary text-primary-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                          <Input
                            type="text"
                            value={inspectSearch}
                            onChange={(e) => setInspectSearch(e.target.value)}
                            placeholder="Filter questions or answers..."
                            className="h-8 w-full bg-background text-xs sm:w-64"
                          />
                        </div>
                      </div>
                    )}
                  </CardHeader>

                  <CardContent className="overflow-y-auto p-5 [scrollbar-width:thin]">
                    {inspectLoading ? (
                      <div className="py-12 text-center text-xs text-muted-foreground">
                        Loading answers...
                      </div>
                    ) : filteredAnswers.length === 0 ? (
                      <div className="py-12 text-center text-xs text-muted-foreground">
                        No matching questions.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {filteredAnswers.map(({ ans, idx }) => {
                          const isAnswered = ans.display_value !== "—";
                          return (
                            <div
                              key={ans.question_id}
                              className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                                isAnswered
                                  ? "border-border bg-background"
                                  : "border-border/50 bg-background/40 opacity-65"
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <Badge variant="outline" className="px-2 py-0.5 text-[10px] font-mono">
                                      Q{idx + 1}
                                    </Badge>
                                    <span className="text-[11px] text-muted-foreground">
                                      {QUESTION_TYPE_LABELS[ans.question_type]}
                                    </span>
                                  </div>
                                  <span
                                    className={`h-2 w-2 rounded-full ${
                                      isAnswered ? "bg-foreground/80" : "bg-muted-foreground/30"
                                    }`}
                                  />
                                </div>
                                <p className="mt-2 text-sm font-medium leading-snug text-foreground">
                                  {ans.question_title}
                                </p>
                              </div>

                              <div className="mt-3 pt-2.5 border-t border-border/60">
                                {hideAnswers && isAnswered ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/70 px-2.5 py-1 text-[11px] text-muted-foreground select-none">
                                    <AppIcon icon={SquareLock02Icon} size={11} />
                                    Hidden in discreet mode
                                  </span>
                                ) : !isAnswered ? (
                                  <span className="text-xs italic text-muted-foreground">
                                    Not answered yet
                                  </span>
                                ) : ans.question_type === "multiple_choice" ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {ans.display_value.split(", ").map((item, i) => (
                                      <Badge key={i} variant="secondary" className="text-xs">
                                        {item}
                                      </Badge>
                                    ))}
                                  </div>
                                ) : ans.question_type === "single_choice" ? (
                                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1">
                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold text-foreground">
                                      {ans.display_value.slice(0, 2).toUpperCase()}
                                    </span>
                                    <span className="text-xs font-medium text-foreground">
                                      {ans.display_value}
                                    </span>
                                  </div>
                                ) : (
                                  <p className="text-sm font-medium text-foreground">
                                    {ans.display_value}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  delay = 0,
}: {
  label: string;
  badge?: string;
  value: string | number;
  trend?: string;
  sub: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 360, damping: 28, delay }}
      whileHover={{ y: -2 }}
    >
      <Card className="bg-card border-border transition-colors">
        <CardHeader className="pb-1">
          <CardDescription className="text-xs font-medium">{label}</CardDescription>
          <CardTitle className="truncate pt-1 font-display text-3xl font-bold tabular-nums">
            {value}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <p className="text-xs text-muted-foreground">{sub}</p>
        </CardContent>
      </Card>
    </motion.div>
  );
}

function StatusBadge({ status }: { status: ParticipantAdmin["voting_status"] }) {
  if (status === "completed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        Done
      </span>
    );
  }
  if (status === "in_progress") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
        In Process
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-zinc-600" />
      Not Started
    </span>
  );
}
