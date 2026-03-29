# Contributing

This project is experimental and tightly coupled to private ChatGPT backend behavior, so changes should stay small, testable, and easy to revert.

## Before Opening a Change

- Reproduce the issue against a current Agent Zero Docker container
- Keep the bridge install flow working on both Windows and bash-based environments
- Avoid broad refactors unless they remove a clear maintenance problem

## Local Validation

Run the existing lightweight checks before proposing a change:

- `npm run validate`
- `bash -n bridge.sh`
- `bash -n install.sh`
- `bash -n uninstall.sh`
- `bash -n release.sh`
- `npm run package-release`

## Scope Guidelines

- Keep auth handling and token storage changes conservative
- Do not log tokens, auth codes, or raw OAuth responses
- Preserve the current install contract unless you update the guide and release bundle together
- If a change alters how users configure the plugin in Agent Zero, update the README to match

## Release Expectations

- The project should remain clearly marked experimental
- Do not describe the integration as officially supported by OpenAI
- Prefer compatibility fixes and operational clarity over feature expansion
