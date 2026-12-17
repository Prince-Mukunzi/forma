# Contributing to Forma

Thank you for your interest in contributing to **Forma**!

## Getting Started

1. Fork the repository and clone your fork.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.local.example` to `.env.local` and configure any needed variables.
4. Start the dev server:
   ```bash
   npm run dev
   ```

## Pull Request Checklist

- Create a focused feature or fix branch from `main`.
- Ensure TypeScript compiles cleanly: `npx tsc --noEmit`.
- Verify the production build succeeds: `npm run build`.
- Never commit `.env*` files (except `.env.local.example`) or `.data/` runtime artifacts.
- Keep commit messages clear and concise.

## Reporting Bugs & Requesting Features

Please open a GitHub Issue using the provided templates with clear reproduction steps or use cases.
