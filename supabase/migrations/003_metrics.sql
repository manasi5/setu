-- Founder view, readable only in the Supabase SQL editor. Real and sample cases are counted apart.
create schema if not exists metrics;
create view metrics.funnel as
with steps(n, name) as (values (1,'signed_up'),(2,'customer_added'),(3,'rejection_uploaded'),(4,'operator_invited'),
                               (5,'response_received'),(6,'draft_generated'),(7,'reply_approved')),
counts as (
  select s.n, s.name,
    count(distinct e.user_id) as people,
    count(distinct e.user_id) filter (where coalesce((e.props->>'is_sample')::boolean, false) = false) as people_real_cases
  from steps s left join public.events e using (name) group by 1, 2)
select n as step, name, people, people_real_cases,
  round(100.0 * people / nullif(lag(people) over (order by n), 0), 1) as percent_of_previous
from counts order by n;

create view metrics.time_to_approval as
select c.is_sample, count(*) as approved,
  round((percentile_cont(0.5) within group (order by extract(epoch from c.approved_at - c.created_at) / 3600))::numeric, 1) as median_hours
from public.cases c where c.approved_at is not null group by 1;

create view metrics.weekly_active as
select date_trunc('week', created_at)::date as week, count(distinct user_id) as people from public.events group by 1 order by 1;
