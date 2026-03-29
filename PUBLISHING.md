# Publishing Guide

This document collects the remaining non-code material needed to publish the project cleanly.

## Recommended Repository Name

`agent-zero-chatgpt-subscription-direct`

## Repository Description

Experimental Agent Zero plugin and local bridge for using a ChatGPT subscription through direct ChatGPT OAuth instead of standard API keys.

## Suggested Topics

- `agent-zero`
- `chatgpt`
- `oauth`
- `docker`
- `plugin`
- `bridge`
- `experimental`

## Recommended Positioning

Use language like this in the repository subtitle, release notes, and pinned issue:

- experimental
- unofficial
- local-first
- intended for advanced testers
- may break when upstream ChatGPT behavior changes

Avoid language like this:

- official OpenAI integration
- stable production provider
- guaranteed ChatGPT compatibility

## License Choice

This project now includes the MIT license and is prepared to publish under MIT unless you intentionally change it.

### Option 1: MIT

Choose MIT if you want:

- maximum reuse
- low friction for community fixes
- permissive redistribution

Tradeoff:

- people can reuse the code very freely, including commercially

### Option 2: Apache-2.0

Choose Apache-2.0 if you want:

- permissive sharing
- an explicit patent grant
- a more formal open-source posture

Tradeoff:

- slightly heavier than MIT

### Option 3: Keep It Closed

Choose this if you want:

- source-visible but not open-source release control
- no ambiguity about reuse rights

Tradeoff:

- fewer outside contributions
- less community adoption

## My Recommendation

If you want public testing and outside fixes, use `MIT`.

If you want public visibility but you are not yet comfortable with reuse rights, keep it closed until the integration stabilizes.

What I would not do is leave the project ambiguous for long. Publish either with a real permissive license or with a clearly intentional closed posture.

## Suggested First Release Title

`v0.2.0 - Experimental public beta`

## Suggested First Release Notes

### Summary

This is the first public experimental release of `ChatGPT Subscription Direct` for Agent Zero.

It adds a local bridge plus Agent Zero provider plugin that lets advanced users authenticate with ChatGPT and use their subscription through Agent Zero without relying on the Codex harness.

### What’s Included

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
7. Select `ChatGPT Subscription Direct` as the chat and utility provider.

### Feedback Requested

Please report:

- install issues
- token refresh failures
- container connectivity issues
- model compatibility problems
- regression after ChatGPT backend changes

Redact tokens and secrets before posting logs.

## Pre-Publish Checklist

- Create the public repository
- Set the repository description and topics
- Push the current cleaned package
- Create the first GitHub release from the generated zip
- Add screenshots of the plugin settings page
- Add one pinned issue explaining the experimental status
- Verify install on at least one clean machine or VM
- Verify uninstall once on a clean machine or VM
- Verify a fresh ChatGPT login flow from zero state
- Verify token refresh after expiry or forced restart

## Nice-To-Have After Publishing

- add screenshots or a short GIF
- add a compatibility matrix by platform
- add a known-issues section
- add a changelog
- add macOS/Linux live installation validation from clean environments
