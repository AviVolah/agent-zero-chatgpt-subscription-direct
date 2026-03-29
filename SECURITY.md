# Security

This project handles ChatGPT OAuth tokens locally and should be treated as sensitive software.

## Supported Scope

Security reports are most useful when they involve:

- token exposure
- insecure local storage
- unsafe local network exposure
- command injection in installer or bridge scripts
- cross-origin access that should be blocked

## Reporting

Do not open public issues for suspected token-handling or auth-flow vulnerabilities.

Instead, share:

- a concise description
- impact
- steps to reproduce
- affected platform
- whether the issue requires local access or remote access

## Current Security Posture

- Windows uses DPAPI for stored auth by default
- macOS uses Keychain when available
- Linux uses `secret-tool`/libsecret when available
- browser-facing bridge endpoints are restricted to trusted local origins
- the bridge uses a per-install local API key for the OpenAI-compatible endpoint

## Known Limits

- The integration depends on private backend behavior and may require rapid fixes when upstream behavior changes
- Fallback plaintext storage is still possible on systems without an available OS credential store
- This project is intended for local use with a user-controlled machine, not multi-tenant hosting
