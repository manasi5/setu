# Product notes

Facts here come from PRD v1.1. Judgements made while building are marked *(judgement)*.

## First principles

1. A customer will only accept a cause that can be backed up. So Setu stores answers first and writes second.
2. The person replying usually did not run the job. So the operator has to be reachable, in their own language, without an account.
3. An operator who expects blame will say little. So questions are neutral and names stay out of the reply.
4. Software cannot know a cause. So a cause is never confirmed by Setu, only by a person.

## Double Diamond

| Stage | What it holds |
|---|---|
| Discover | 6 interviews, 11 survey answers, supplier manuals (PRD 3 to 5) |
| Define | "When a customer rejects a lot, small auto-component suppliers struggle to find the real cause from the shop floor in time, putting a hard-to-replace customer at risk." |
| Develop | Five options compared (PRD 11.1); the fact-collecting agent chosen |
| Deliver | This MVP. Still to prove with real cases: how often rejections happen, and whether operators hold the missing detail |

## Value template

For **the owner or quality person at a machining workshop of up to 50 people**, who **must explain a rejected lot but did not run the job**, Setu **collects the facts from the operator and drafts a reply**. Unlike **8D report tools**, which expect the facts to be typed in, it **goes and gets them**.

## Needs

| Who | Needs | In Setu |
|---|---|---|
| Owner or quality person | The deadline, what is missing, a safe draft | Days left on every list, questions, reply with sources |
| Operator | Quick, own language, no blame | One question a screen, voice first, no login |
| Customer's quality team | A clear cause with evidence | Numbered records; open points say "Not confirmed yet" |

## Impact and satisfaction *(judgement, not survey data)*

| Feature | Impact on the problem | Satisfaction | Decision |
|---|---|---|---|
| Operator link with voice | High | High | Core |
| Follow-up on vague answers | High | Medium | Core |
| Reply with evidence and approval | High | High | Core |
| Reading the rejection | Medium | High | Core |
| Reminders | Medium | Medium | Simple version |
| Promises on the customer page | Medium | Medium | Simple version |
| Team accounts, customer report formats | Low for now | Medium | Later |

## Feature chunks

1. **Know**: upload, details, reply date
2. **Ask**: questions, link, voice/photo/text, follow-up, reminders
3. **Check**: accept or leave out each answer
4. **Reply**: draft, confirm, approve, download
5. **Remember**: customer page with past rejections and promises

## What Setu suggests next (prescriptive)

Each list line says the next step: check the details, choose who to ask, reminder due, no answer after 2 reminders, answers ready to check, reply ready to check. These are fixed rules in `src/lib/format.ts`, not predictions.

## Plans *(proposal, not tested with customers)*

Basic ₹599 a month for up to 5 rejections, Premium ₹1,499 with no limit. Both sit inside the price bands asked about in Settings. The trial is free, no payment is taken and no limit is enforced. Prices live only in `src/lib/plans.ts`. Anything not built is marked "Planned" on the page.

## Not in this version

- Setu does not send messages by itself. It shows a QR code and a message to copy, and shows when a reminder is due. Automatic sending on WhatsApp needs a paid WhatsApp Business account.
- One login per workshop. The database already supports more members.
- Word files cannot be read. Paste the text instead.
