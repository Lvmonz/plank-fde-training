---
title: "Customer Data Access and Privacy Policy"
team: support
summary: "Least-privilege rules, audit logging, and handling requirements for accessing customer workspaces during troubleshooting."
updatedAt: "2026-04-04"
---

## Principle of Least Privilege

Support and engineering personnel may access customer workspace data **only** when necessary to resolve an active support ticket, security investigation, or legally required request.

## Authorized Access Rules

1. Obtain explicit written customer consent in the support ticket before inspecting private workspace records or impersonating a user session.
2. Access production data solely through audited internal admin tools—never share credentials or export raw database tables to personal machines.
3. Limit access duration to the active troubleshooting window and revoke elevated permissions immediately after resolution.

## Handling Sensitive Information

- Redact passwords, access tokens, payment card numbers, and government IDs from screenshots, logs, and internal tickets.
- Never paste customer personally identifiable information (PII) into unapproved third-party tools or public issue trackers.
- Store temporary diagnostic files only in approved encrypted storage and purge them within **7 days** of ticket closure.

## Privacy Requests and Incident Reporting

Data export, deletion, or suspected unauthorized disclosure requests must be escalated immediately via a `support` high-priority request so Legal and Security can respond within statutory timelines.
