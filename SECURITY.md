# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Production Hardening

Before deploying Forma to a public or shared environment:

1. **Set `AUTH_SECRET`**: Provide a strong random secret (at least 16 characters, e.g. `openssl rand -hex 32`) via environment variables so session cookies are signed with a persistent secret.
2. **Change `ADMIN_PASSCODE`**: Do not use the default `2026` passcode in production. Set `ADMIN_PASSCODE` before first boot.
3. **Use HTTPS**: Deploy behind TLS/HTTPS so `Secure` session cookies are enforced.
4. **Keep `GROQ_API_KEY` Server-Side**: Set `GROQ_API_KEY` in your server environment rather than entering keys in the browser UI on shared devices.
5. **Protect `.data/`**: Ensure `.data/` (which holds SQLite databases and fallback session secrets) is never exposed publicly or committed to version control.

## Reporting a Vulnerability

If you discover a security vulnerability, please do **not** open a public issue. Instead, report it privately to the maintainer via GitHub Security Advisories or directly by email.
