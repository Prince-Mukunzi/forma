export interface CategoryTheme {
  badgeBg: string;
  badgeText: string;
  borderAccent: string;
  ceremonyBg: string;
  ringColor: string;
}

const MONOCHROME_THEME: CategoryTheme = {
  badgeBg: "bg-white/10",
  badgeText: "text-white",
  borderAccent: "border-white",
  ceremonyBg: "bg-[#0A0A0A]",
  ringColor: "ring-white/25",
};

const CEREMONY_TONES: Record<string, string> = {
  gold: "bg-[#0A0A0A]",
  purple: "bg-[#111113]",
  emerald: "bg-[#0D0D0F]",
  rose: "bg-[#141416]",
  amber: "bg-[#0F0F11]",
  cyan: "bg-[#121214]",
};

export function getCategoryTheme(accent: string): CategoryTheme {
  return {
    ...MONOCHROME_THEME,
    ceremonyBg: CEREMONY_TONES[accent] ?? "bg-[#0A0A0A]",
  };
}
