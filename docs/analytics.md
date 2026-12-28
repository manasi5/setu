# Analytics

Events go to PostHog and to the `events` table, so the numbers survive ad blockers. No names, document text or answers are sent. PostHog never loads on operator links, because the link itself is the key.

## AARRR

| Stage | Event | Question it answers |
|---|---|---|
| Acquisition | `landing_viewed` (source) | Where do people come from? |
| Activation | `signed_up` to `reply_approved` | Do they reach an approved reply? |
| Retention | any event in a later week | Do they come back? |
| Referral | `referral_shared`, `landing_viewed` source = referral | Do they tell others? |
| Revenue | `price_answered` (band) | What would they pay? No payment is taken |

## Funnel

`signed_up` > `customer_added` > `rejection_uploaded` > `operator_invited` > `response_received` > `draft_generated` > `reply_approved`

In PostHog: Product analytics > New insight > Funnel, add the seven events in order, and turn on "Time to convert". Make a second copy filtered to `is_sample = false`, because the PRD counts sample and real cases separately.

Also sent: `workshop_added`, `operator_link_opened`, `gap_closed`, `marked_not_confirmed`, `reply_downloaded`.

## Without PostHog

Run these in the Supabase SQL editor:

    select * from metrics.funnel;            -- people per step, and % of the step before
    select * from metrics.time_to_approval;  -- median hours, sample and real apart
    select * from metrics.weekly_active;
    select provider, error, count(*) from ai_usage group by 1, 2;

## Targets (PRD 13.2)

50 users onboarded; 15 approved replies, 3 of them real cases; 60% of links answered; under 10% agent failures.
