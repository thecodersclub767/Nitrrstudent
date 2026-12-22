-- Run after leaderboard.sql.
alter table cl_who add column public boolean not null default false;
update cl_who set public=true; -- earlier sign-ups had already consented to publishing
grant update(public) on cl_who to authenticated;
drop function cl_board(text);
create function cl_board(q text default '') returns table(k text,name text,branch text,roll text,sem int,spi numeric,cpi numeric,published date,hit boolean,pub boolean,me boolean)
language sql security definer set search_path=public as $$
select md5(w.uid::text),r.name,r.branch,case when w.show_roll then w.roll else left(w.roll,2)||'****'||right(w.roll,2) end,s.sem,s.spi,s.cpi,s.published,w.roll=q,w.public,coalesce(w.uid=auth.uid(),false)
from cl_res s join cl_who w using(uid) join cl_roster r on r.roll=w.roll where s.verified and (w.public or w.uid=auth.uid())$$;
grant execute on function cl_board(text) to anon,authenticated;
