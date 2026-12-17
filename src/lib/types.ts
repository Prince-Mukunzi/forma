export type VotingStatus = "not_started" | "in_progress" | "completed";
export type PollStatus = "open" | "closed";
export type VotingConfigStatus = PollStatus;
export type IdentityMode = "identified_pin" | "hybrid_unlinked" | "full_anonymous";
export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "short_text"
  | "long_text"
  | "rating"
  | "yes_no";

export type CeremonyThemePreset =
  | "spotify_dark"
  | "midnight_indigo"
  | "warm_ember"
  | "emerald_pulse"
  | "rose_velvet"
  | "monochrome";

export type CeremonyBlobPalette =
  | "spotify"
  | "aurora"
  | "sunset"
  | "cyber"
  | "monochrome";

export type CeremonyPrankType =
  | "dino_offline"
  | "lag_freeze"
  | "fake_winner";

export type CeremonyRevealStyle =
  | "auto"
  | "slot_machine"
  | "spotlight_shuffle"
  | "elimination_knockout"
  | "scratch_off"
  | "typewriter_dossier"
  | "curtain_split"
  | "radar_lock"
  | "flip_card"
  | "bar_race"
  | "zoom_slam"
  | "vinyl_spin"
  | "glitch_decode";

export const CEREMONY_REVEAL_STYLES: { id: Exclude<CeremonyRevealStyle, "auto">; label: string }[] = [
  { id: "slot_machine", label: "3-Reel Arcade Slot Machine" },
  { id: "spotlight_shuffle", label: "Spotlight Name Shuffle" },
  { id: "elimination_knockout", label: "Knockout Elimination" },
  { id: "bar_race", label: "Live Tally Bar Race" },
  { id: "flip_card", label: "3D Card Flip" },
  { id: "curtain_split", label: "Stage Curtain Split" },
  { id: "radar_lock", label: "Target Radar Lock-On" },
  { id: "glitch_decode", label: "Signal Cipher Decode" },
  { id: "typewriter_dossier", label: "Classified Dossier Reveal" },
  { id: "scratch_off", label: "Foil Scratch-Off Wipe" },
  { id: "vinyl_spin", label: "Turntable Spin-Down" },
  { id: "zoom_slam", label: "Kinetic Zoom Slam" },
];

export interface CeremonyQuestionCopy {
  intro_line?: string;
  reveal_line?: string;
  prank?: CeremonyPrankType | "none";
  reveal_style?: CeremonyRevealStyle;
}

export interface CeremonyConfig {
  theme_preset: CeremonyThemePreset;
  enable_noise: boolean;
  noise_opacity: number;
  enable_blobs: boolean;
  blob_palette: CeremonyBlobPalette;
  blob_intensity: "subtle" | "medium" | "vivid";
  animate_blobs: boolean;
  enable_pranks: boolean;
  prank_intensity: "subtle" | "balanced" | "chaotic";
  enabled_pranks: CeremonyPrankType[];
  suspense_speed: "fast" | "dramatic" | "torture";
  reveal_style: CeremonyRevealStyle;
  autoplay: boolean;
  ai_tone: string;
  opening_eyebrow: string;
  opening_headline: string;
  opening_subtext: string;
  numbers_headline: string;
  numbers_subtext: string;
  highlights_headline: string;
  highlights_subtext: string;
  final_headline: string;
  final_subtext: string;
  question_copy: Record<string, CeremonyQuestionCopy>;
}

export const DEFAULT_CEREMONY_CONFIG: CeremonyConfig = {
  theme_preset: "monochrome",
  enable_noise: true,
  noise_opacity: 0.14,
  enable_blobs: true,
  blob_palette: "monochrome",
  blob_intensity: "subtle",
  animate_blobs: true,
  enable_pranks: true,
  prank_intensity: "subtle",
  enabled_pranks: ["dino_offline", "fake_winner", "lag_freeze"],
  suspense_speed: "dramatic",
  reveal_style: "auto",
  autoplay: true,
  ai_tone: "Dry wit, sharp, conversational, zero corporate buzzwords, builds real tension",
  opening_eyebrow: "The Results",
  opening_headline: "We asked. You answered.",
  opening_subtext: "Some of these were close. Some of them were not.",
  numbers_headline: "The turnout.",
  numbers_subtext: "Every ballot counted. No take-backs.",
  highlights_headline: "Before we name names.",
  highlights_subtext: "A quick look at how the room split.",
  final_headline: "That's all of them.",
  final_subtext: "Until next time.",
  question_copy: {},
};

export interface Poll {
  id: string;
  slug: string;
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
  ceremony_config?: CeremonyConfig;
  created_at: string;
  updated_at: string;
}

export interface ParticipantPublic {
  id: string;
  name: string;
  voting_status: VotingStatus;
  has_email?: boolean;
}

export interface ParticipantAdmin {
  id: string;
  poll_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  invite_code: string;
  pin_display: string;
  voting_status: VotingStatus;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  answered_count?: number;
  total_questions?: number;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  label: string;
  description: string | null;
  avatar_url: string | null;
  sort_order: number;
}

export interface PollQuestion {
  id: string;
  poll_id: string;
  title: string;
  description: string;
  question_type: QuestionType;
  required: boolean;
  min_selections: number | null;
  max_selections: number | null;
  special_instruction: string | null;
  theme_accent: string;
  sort_order: number;
  options: QuestionOption[];
}

export interface SubmissionAnswerInput {
  question_id: string;
  option_id?: string | null;
  option_ids?: string[] | null;
  text_value?: string | null;
  rating_value?: number | null;
}

export interface IndividualAnswerDetail {
  question_id: string;
  question_title: string;
  question_type: QuestionType;
  display_value: string;
  option_id: string | null;
  option_ids: string[];
  text_value: string | null;
  rating_value: number | null;
}

export interface SubmissionRecord {
  id: string;
  poll_id: string;
  participant_id: string | null;
  participant_name: string | null;
  submitted_at: string;
  status?: "completed" | "in_progress";
  answers: IndividualAnswerDetail[];
}

export interface OptionResult {
  option_id: string;
  label: string;
  description: string | null;
  avatar_url: string | null;
  votes: number;
  percentage: number;
}

export interface QuestionResult {
  question_id: string;
  title: string;
  description: string;
  question_type: QuestionType;
  theme_accent: string;
  sort_order: number;
  total_responses: number;
  is_tie: boolean;
  winners: OptionResult[];
  runner_up: OptionResult | null;
  standings: OptionResult[];
  text_responses: { submission_id: string; respondent: string; text: string; submitted_at: string }[];
  average_rating: number | null;
}

export interface MvpBreakdownEntry {
  question_id: string;
  question_title: string;
  votes: number;
}

export interface MvpLeaderEntry {
  name: string;
  votes: number;
  breakdown: MvpBreakdownEntry[];
}

export interface PollWrappedStats {
  total_participants: number;
  total_submissions: number;
  total_questions: number;
  total_answers_cast: number;
  participation_percentage: number;
  most_nominated_member: { name: string; nominations: number } | null;
  top_mvps?: MvpLeaderEntry[];
  most_competitive_question: { title: string; margin: number; total_votes: number } | null;
  closest_result: { title: string; winner_votes: number; runner_up_votes: number } | null;
  most_unanimous_question: { title: string; winner_name: string; percentage: number } | null;
}

export interface ResultsPayload {
  poll: Poll;
  preview_mode?: boolean;
  overview: {
    total_participants: number;
    completed_ballots: number;
    outstanding_ballots: number;
    in_progress_count: number;
    not_started_count: number;
    completion_percentage: number;
    total_submissions: number;
  };
  wrapped_stats: PollWrappedStats;
  questions: QuestionResult[];
}
