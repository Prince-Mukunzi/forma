# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - 2026-12-17

### Added
- Multi-format poll and awards builder (`/admin`) with drag/reorder, themes, and custom completion screens.
- Voter experience (`/vote`) supporting identified PIN, verified secret ballot (unlinked), and anonymous modes with draft persistence.
- Live ceremony presentation studio (`/ceremony`) with animated reveals, confetti, and organizer preview mode.
- Kairo AI Studio powered by Groq for poll ideation and tool-assisted management.
- Real-time admin updates via Server-Sent Events (`/api/admin/stream`) and CSV/JSON export.
- Embedded SQLite persistence (`node:sqlite`) and Supabase/PostgreSQL initial migration.
- Security hardening: `.data/` gitignored, `.env.local.example` template, HTTPS-aware `Secure` cookies, and `SECURITY.md`.
