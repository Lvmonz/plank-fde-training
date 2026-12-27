---
title: "Incident Response and On-Call Policy"
team: engineering
summary: "Severity definitions, response SLAs, communication cadence, and blameless postmortem requirements for production incidents."
updatedAt: "2026-04-14"
---

## Severity Classification

| Severity | Definition                                              | Acknowledgement SLA | Status Update Cadence |
| :------- | :------------------------------------------------------ | :------------------ | :-------------------- |
| SEV-1    | Complete service outage or active data security event   | 15 minutes          | Every 30 minutes      |
| SEV-2    | Major workflow degradation affecting multiple customers | 30 minutes          | Every 60 minutes      |
| SEV-3    | Minor feature impairment with an available workaround   | 4 business hours    | Daily until resolved  |

## Incident Roles

- **Incident Commander (IC):** Coordinates triage, assigns mitigation tasks, and owns escalation decisions.
- **Communications Lead:** Publishes customer status updates and internal executive summaries on schedule.
- **Subject Matter Engineer:** Investigates root cause, executes rollbacks or hotfixes, and verifies service recovery.

## On-Call Rotation Rules

1. Primary and secondary engineers rotate weekly on Mondays at 10:00 UTC.
2. Shifts may be swapped with advance notice in the scheduling tool so coverage gaps never occur.
3. Engineers paged outside normal working hours for SEV-1 or SEV-2 events receive compensatory recovery time the following business day.

## Postmortem Standards

Every SEV-1 and SEV-2 incident requires a written, **blameless postmortem** within **3 business days** of resolution. Postmortems must capture the timeline, contributing factors, detection gaps, and tracked remediation actions with owners and due dates.
