# Publishing Reference

This document records the public repository metadata, release positioning, and maintenance checks for the published project.

## Public Naming

- Project name: `Agent0 ChatGPT Provider Plugin`
- Plugin name in Agent Zero: `ChatGPT Provider Plugin`
- Package and release bundle slug: `agent0-chatgpt-provider-plugin`
- GitHub repository: `agent-zero-chatgpt-subscription-direct`

## Current Repository Metadata

- Repository description: `Experimental Agent Zero plugin and local bridge for using a ChatGPT subscription through direct ChatGPT OAuth instead of standard API keys.`
- Topics:
  - `agent-zero`
  - `chatgpt`
  - `oauth`
  - `docker`
  - `plugin`
  - `bridge`
  - `experimental`

## Positioning Guardrails

Keep this language consistent across the README, issue templates, and release notes:

- experimental
- unofficial
- local-first
- intended for advanced testers
- may break when upstream ChatGPT behavior changes

Do not describe the project as:

- an official OpenAI integration
- a stable production provider
- guaranteed ChatGPT compatibility

## License

The repository is published under `MIT`.

Reasoning to reuse when needed:

- MIT keeps reuse simple and low-friction.
- It matches the goal of broad tester adoption and easy community fixes.
- The project is experimental, so a simple permissive license is a better fit than a heavier notice or patent structure.

## First Public Release Record

- Title: `v0.2.0 - Experimental public beta`
- Tag: `v0.2.0`
- Release asset: `agent0-chatgpt-provider-plugin-0.2.0.zip`

### Summary

This is the first public experimental release of `Agent0 ChatGPT Provider Plugin`.

It adds a local bridge plus Agent Zero provider plugin that lets advanced users authenticate with ChatGPT and use their subscription through Agent Zero without relying on the Codex harness.

### What's Included

- direct ChatGPT OAuth flow
- Agent Zero provider plugin
- local OpenAI-compatible bridge for Agent Zero
- Windows, macOS, and Linux install entrypoints
- Docker container discovery and plugin installation helpers
- OS-backed credential storage when available
- release packaging and lightweight validation

### Important Warnings

- This project is unofficial and experimental.
- It depends on private ChatGPT backend behavior that may change without notice.
- It is intended for local use by advanced testers, not production-critical deployments.
- If upstream behavior changes, the plugin may require maintenance before it works again.

### Setup

1. Download the release bundle.
2. Run `npm run setup`
3. Refresh Agent Zero.
4. Open the plugin settings page.
5. Sign in with ChatGPT.
6. Copy the local API key into Agent Zero settings.
7. Select `ChatGPT Provider Plugin` as the chat and utility provider.

### Feedback Requested

Please report:

- install issues
- token refresh failures
- container connectivity issues
- model compatibility problems
- regressions after ChatGPT backend changes

Redact tokens and secrets before posting logs.

## Ongoing Release Checks

For future releases, keep these checks in the loop:

- verify sign-in, token refresh, and a normal multi-turn chat on a clean Agent Zero container
- verify install from a fresh checkout
- verify uninstall once from a fresh environment
- verify `npm run validate`
- verify `npm run package-release`
- confirm the release asset name matches the package slug and version

## Nice To Add Later

- screenshots or a short GIF
- a compatibility matrix by platform
- a known-issues section
- a changelog
- macOS/Linux live installation validation from clean environments
