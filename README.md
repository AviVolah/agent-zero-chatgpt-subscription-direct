# ChatGPT Subscription Direct for Agent Zero

Experimental bridge and plugin that lets Agent Zero use a ChatGPT subscription through direct ChatGPT OAuth rather than a normal OpenAI API key.

This project is intended for advanced testers who understand that the integration may break when ChatGPT backend behavior changes.

## Status

- Experimental
- Unofficial
- Depends on private ChatGPT backend behavior that may change without notice
- Not affiliated with or supported by OpenAI
- Best suited for personal use or small-scale testing, not production-critical deployments

## What It Installs

- A local background bridge that handles ChatGPT OAuth, token refresh, and OpenAI-compatible `/v1` endpoints for Agent Zero
- An Agent Zero provider plugin named `ChatGPT Subscription Direct`
- Autostart integration:
  - Windows scheduled task
  - macOS LaunchAgent
  - Linux user-level `systemd` service when available

## Requirements

- Windows, macOS, or Linux
- Node.js
- Docker Desktop
- A running Agent Zero Docker container
- A ChatGPT plan that supports the models you want to use

## Quick Start

1. Open a terminal in this folder.
2. Run `npm run setup`
3. Refresh Agent Zero in the browser.
4. Open the `ChatGPT Subscription Direct` plugin settings page.
5. Click `Sign in with ChatGPT` if needed.
6. Copy the local API key shown in that page.
7. In Agent Zero settings, set that key for `ChatGPT Subscription Direct`.
8. Choose `ChatGPT Subscription Direct` as the chat and utility provider.

## Before You Share It

- Test sign-in, token refresh, and a normal multi-turn chat on a clean Agent Zero container
- Make sure users understand they are signing into ChatGPT through an unofficial bridge
- Expect maintenance whenever OpenAI changes private auth or backend behavior

## Useful Commands

- `npm run validate`
- `npm run status`
- `npm run restart`
- `npm run install-plugin`
- `npm run remove-plugin`
- `npm run uninstall`
- `npm run package-release`
- `npm run clean`

## Optional Installer Inputs

- If more than one Agent Zero container is running, pass the target container name:
  - Windows: `powershell -ExecutionPolicy Bypass -File .\install.ps1 -ContainerName your-container`
  - macOS/Linux: `CONTAINER_NAME=your-container npm run setup`
- If Docker cannot resolve the host bridge automatically from inside the container:
  - Windows: `powershell -ExecutionPolicy Bypass -File .\install.ps1 -ContainerBridgeHost your-host`
  - macOS/Linux: `CONTAINER_BRIDGE_HOST=your-host npm run setup`

## Storage

- Windows stores bridge auth with DPAPI
- macOS uses Keychain when available
- Linux uses `secret-tool`/libsecret when available
- Fallback is a local state file only when no OS credential store is available

## Uninstall

Run `npm run uninstall`

If you want to keep the stored ChatGPT auth state:

- Windows: `powershell -ExecutionPolicy Bypass -File .\uninstall.ps1 -KeepAuthState`
- macOS/Linux: `KEEP_AUTH_STATE=1 npm run uninstall`

## Release Bundle

Run `npm run package-release`

That creates a zip in `dist/` that includes the bridge, plugin, installer scripts, and this guide.

## Repository Notes

- CI runs lightweight validation on Windows and Ubuntu
- The repository is prepared for public testing under the MIT license
- If you publish it, keep the experimental warning prominent in the repo description and release notes

## Publishing

If you are preparing a public repository or first release, use the bundled publishing guide for:

- repository description
- suggested topics
- license decision guidance
- first release notes
- pre-publish checklist
