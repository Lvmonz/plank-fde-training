---
title: "Customer Escalation and SLA Policy"
team: support
summary: "Response time commitments, priority triage criteria, and cross-team escalation paths for customer support tickets."
updatedAt: "2026-04-11"
---

## Priority Levels and Response SLAs

| Priority | Customer Impact                                | First Response Target | Escalation Threshold       |
| :------- | :--------------------------------------------- | :-------------------- | :------------------------- |
| Urgent   | Production workflow blocked for all users      | 30 minutes            | Immediate to Engineering   |
| High     | Critical workflow degraded with partial impact | 2 business hours      | 4 hours without root cause |
| Normal   | Standard question or isolated non-blocking bug | 1 business day        | 3 business days            |
| Low      | Enhancement request or documentation question  | 2 business days       | Weekly triage review       |

## Triage Workflow

1. Confirm customer identity, affected workspace, and reproduction steps before changing ticket priority.
2. Check active incident channels and known-issue trackers to link duplicate reports promptly.
3. Provide a clear next-update timestamp in every customer reply, even while investigation is ongoing.

## Escalation to Engineering

When escalating a ticket to Engineering, include:

- Exact timestamps in UTC, request IDs, and affected route or integration names.
- Minimal reproduction steps and expected vs. actual behavior.
- Business impact summary and any active customer workaround.

## Ticket Closure

Close tickets only after confirming resolution with the customer or after **5 business days** with no response following two follow-up reminders.
