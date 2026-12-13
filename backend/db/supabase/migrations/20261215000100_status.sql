-- Phase 16: the public status page needs two counts and nothing else.
create function br_pipeline_status()
returns table (unpublished_events bigint, oldest_unpublished_seconds integer, open_dead_letters bigint)
language sql
security definer
set search_path = public
as $$
  select
    (select count(*) from outbox where published_at is null),
    coalesce((select extract(epoch from now() - min(created_at))::integer from outbox where published_at is null), 0),
    (select count(*) from dead_letter where status = 'open');
$$;
revoke all on function br_pipeline_status() from public;
grant execute on function br_pipeline_status() to br_api;
