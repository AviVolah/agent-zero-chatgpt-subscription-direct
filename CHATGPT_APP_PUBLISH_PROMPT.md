# ChatGPT App Publish Prompt

Use this prompt in the ChatGPT app that has access to GitHub:

---

You have access to GitHub. I want you to take the local project in this folder and prepare/publish it as a public experimental GitHub repository and first release.

Work carefully and do not improvise major product decisions beyond what is written below.

## Project Context

This project is an experimental Agent Zero plugin plus local bridge that lets users authenticate with ChatGPT and use their ChatGPT subscription inside Agent Zero instead of supplying standard API keys.

This integration is:

- experimental
- unofficial
- dependent on private ChatGPT backend behavior
- intended for advanced testers, not production-critical use

Do not present it as an official OpenAI integration.

## Publishing Goal

Create a clean public GitHub repository, push the current project contents, add the chosen license, configure repository metadata, and publish the first GitHub release using the generated release bundle zip.

## Repository Name

Use this repository name:

`agent-zero-chatgpt-subscription-direct`

## Repository Description / About Text

Use this exact repository description:

`Experimental Agent Zero plugin and local bridge for using a ChatGPT subscription through direct ChatGPT OAuth instead of standard API keys.`

## Suggested Topics

Set these repository topics:

- agent-zero
- chatgpt
- oauth
- docker
- plugin
- bridge
- experimental

## License Decision

Use the existing `MIT` license already present in the project.

Reasoning:

1. The main goal of this project is broad tester adoption and low-friction community fixes, not patent-heavy enterprise governance.
2. GitHub’s Choose a License guidance recommends MIT when the goal is “simple and permissive.”
3. The MIT license grants broad reuse rights, including use, modification, distribution, sublicensing, and sale, while mainly requiring preservation of copyright and license notices.
4. Apache-2.0 is also permissive, but its biggest extra value is an explicit patent grant and additional notice mechanics. For this specific project, that extra complexity is probably not worth the added friction.
5. This project is a local bridge/plugin for an experimental integration, so simplicity and adoption matter more than a more formal patent posture.

Important:

- Keep the existing MIT license file in place.
- Preserve package metadata and docs that now state MIT explicitly.

## Source Basis For That License Decision

Use this reasoning as the basis if you need to summarize it in the repo:

- GitHub’s Choose a License says MIT is the choice when you want something simple and permissive.
- MIT allows use, copy, modify, merge, publish, distribute, sublicense, and sell, subject mainly to preserving copyright and license notices.
- Apache-2.0 is similar but adds an explicit patent license and more formal notice/patent structure.
- For this project, MIT is the best fit because the priority is easy reuse and contribution, not patent-heavy governance.

## Files Already Prepared

This project should already contain publish-prep material including:

- README
- CONTRIBUTING
- SECURITY
- PUBLISHING
- release scripts
- install scripts
- GitHub Actions validation workflow

Reuse those files unless something small must be edited to align with the final MIT choice or the final repository URL.

## Tasks To Complete

1. Inspect the project folder and confirm the release bundle can be built.
2. Initialize or use the local git repository as needed.
3. Create the GitHub repository named `agent-zero-chatgpt-subscription-direct`.
4. Set the repository description to the exact text above.
5. Set the topics listed above.
6. Push the current project contents.
7. Create the first release with this title:
   `v0.2.0 - Experimental public beta`
8. Upload the generated release zip from the `dist` folder as a release asset.
9. Use the release notes below as the release body.
10. If the repo supports pinned issues, create a pinned issue summarizing that the project is experimental and unofficial.

## First Release Notes

Use this exact release title:

`v0.2.0 - Experimental public beta`

Use this release body:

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
- regressions after ChatGPT backend changes

Redact tokens and secrets before posting logs.

## Pinned Issue Text

Create a pinned issue with a title like:

`Experimental status and support expectations`

Use body text like:

This repository is an experimental and unofficial Agent Zero integration for using a ChatGPT subscription through direct ChatGPT OAuth.

Before opening issues, please assume:

- the integration may break when upstream ChatGPT behavior changes
- this is intended for local use and advanced testing
- no one should post tokens, auth codes, refresh tokens, or unredacted secrets

Good issue reports include:

- platform
- Docker environment
- exact install path used
- reproducible steps
- redacted logs

## Constraints

- Do not claim affiliation with OpenAI.
- Do not remove the experimental warnings.
- Do not replace MIT with another license unless you find a blocker that must be explained clearly.
- Do not make unrelated code changes.
- If any GitHub field cannot be set automatically, tell me exactly which field still needs a manual click.

## Output Expected From You

At the end, report:

1. repository URL
2. release URL
3. whether MIT was added successfully
4. any manual follow-up still required

---
