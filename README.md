# Forma

**Interactive polls, forms, secret-ballot voting, and live presentation studio — built with Next.js, SQLite, and optional AI assistance.**

Forma lets organizers create multi-format polls and award ballots, manage participant rosters with PIN/invite-code verification or anonymous voting, monitor live responses over Server-Sent Events, and host dramatic live result reveals in Presentation Studio.

---

## Features

- **Flexible Poll & Form Builder** — Supports single-choice, multiple-choice (with max selection caps), short text, long text, and 1–5 rating questions.
- **Identity & Privacy Modes** — Choose between identified PIN-verified ballots, **Verified Secret Ballot** (roster + PIN verification with unlinked anonymous responses), or fully anonymous public polls.
- **Live Presentation & Ceremony Studio** — Full-screen reveal mode (`/ceremony`) with confetti, animated podiums, sound effects, and live preview for organizers.
- **Kairo AI Studio** — Built-in Groq-powered assistant in `/admin` for ideating polls, drafting questions/nominees, and executing workspace actions via tool calling.
- **Real-Time Admin Dashboard** — Live response streaming (SSE), participant completion tracking, interactive charts, and CSV/JSON export.
- **Zero-Config Persistence** — Embedded SQLite (`node:sqlite`) stored locally in `.data/` with automatic schema initialization and seed data, plus a Supabase/PostgreSQL migration in `supabase/migrations/`.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, Radix UI, Framer Motion, Recharts, Lucide & Hugeicons
- **Database:** Embedded SQLite (`node:sqlite`) + optional PostgreSQL/Supabase migration
- **Auth:** HMAC-SHA256 signed `HttpOnly` session cookies & `scrypt` passcode hashing
- **AI (Optional):** Groq OpenAI-compatible API (`GROQ_API_KEY`)

---

## Quick Start

### 1. Clone and install

```bash
git clone git@github.com:Prince-Mukunzi/forma.git
cd forma
npm install
```

### 2. Configure environment

```bash
cp .env.local.example .env.local
```

Edit `.env.local` and set your secrets:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `AUTH_SECRET` | Recommended (Prod) | Auto-generated in `.data/session.secret` | Secret (min 16 chars) for signing admin & voter session cookies. Generate with `openssl rand -hex 32`. |
| `ADMIN_PASSCODE` | Recommended | `2026` | Initial admin passcode seeded on first boot. Change before deploying. |
| `GROQ_API_KEY` | Optional | — | Server-side Groq API key for Kairo AI Studio. |

### 3. Run the development server

```bash
npm run dev
```

Open:
- **Home / Portal:** [http://localhost:3000](http://localhost:3000)
- **Voter Experience:** [http://localhost:3000/vote](http://localhost:3000/vote)
- **Admin Studio:** [http://localhost:3000/admin](http://localhost:3000/admin)
- **Ceremony Presentation:** [http://localhost:3000/ceremony](http://localhost:3000/ceremony)

---

## Scripts

```bash
npm run dev      # Start Next.js dev server
npm run build    # Production build
npm run start    # Start production server
npm run lint     # Run ESLint
npx tsc --noEmit # TypeScript type check
```

---

## Project Structure

```text
src/
├── app/
│   ├── admin/          # Organizer dashboard & builder
│   ├── api/            # REST & SSE API routes (admin, vote, ceremony)
│   ├── ceremony/       # Live presentation & reveal view
│   └── vote/           # Participant voting experience
├── components/         # UI primitives, charts, AI dock, form builder
└── lib/                # Auth (HMAC/scrypt), SQLite DB, SSE events, Groq agent
supabase/
└── migrations/         # PostgreSQL / Supabase schema & RLS policies
```

---

## Security

Please see [SECURITY.md](./SECURITY.md) for deployment hardening guidelines and vulnerability reporting.

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) to get started.

## License

[MIT](./LICENSE) © 2026 Prince Mukunzi
