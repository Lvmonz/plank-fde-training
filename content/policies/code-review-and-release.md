---
title: "Code Review and Release Policy"
team: engineering
summary: "Pull request quality gates, review ownership, and safe deployment practices for shipping changes to production."
updatedAt: "2026-04-06"
---

## Pull Request Requirements

Every change merged into `main` must pass all automated and peer review gates:

- At least **1 approving review** from a team engineer who did not author the change (2 approvals for authentication, billing, or schema migrations).
- All CI checks green: lint with zero warnings, formatting, type checking, unit tests, and production build.
- Clear summary describing what changed, why it is needed, and how it was verified.

## Review Expectations

1. Keep pull requests focused and reviewable (target under 400 changed lines where practical).
2. Reviewers respond within **1 business day** and distinguish blocking defects from non-blocking suggestions.
3. Never commit secrets, API keys, or local `.env` credentials; rotate immediately if accidental exposure occurs.

## Deployment and Rollback

- Production deploys occur automatically from `main` after CI succeeds.
- High-risk releases must use feature flags or staged rollouts and have a tested rollback path documented before merge.
- Avoid non-emergency production releases on Fridays after 14:00 UTC unless an on-call engineer explicitly signs off to monitor the rollout.
