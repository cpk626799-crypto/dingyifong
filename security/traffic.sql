-- 2027-01-01: independent traffic module. Apply once before publishing frontend.
begin;
create schema if not exists traffic_private;
revoke all on schema traffic_private from public, anon, authenticated;
create table if not exists traffic_private.presence (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null,
  page text not null
);
create table if not exists traffic_private.views (
  member_id uuid not null references public.profiles(id) on delete cascade,
  event_id uuid not null,
  viewed_at timestamptz not null,
  plan text not null,
  page text not null,
  primary key(member_id,event_id)
);
create index if not exists traffic_views_time_idx on traffic_private.views(viewed_at);
create index if not exists traffic_views_member_time_idx on traffic_private.views(member_id,viewed_at desc);
create index if not exists traffic_presence_time_idx on traffic_private.presence(seen_at);
alter table traffic_private.presence enable row level security;
alter table traffic_private.views enable row level security;
revoke all on all tables in schema traffic_private from public,anon,authenticated;

create or replace function traffic_private.active_profile()
returns public.profiles language plpgsql stable security definer set search_path='' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id=auth.uid() and status='active'
    and (starts_at is null or starts_at<=now()) and (expires_at is null or expires_at>now());
  if not found or (p.role is distinct from 'admin' and (p.plan is null or p.plan not in ('free','formal','permanent'))) then
    raise exception 'Membership required' using errcode='42501';
  end if;
  return p;
end $$;
create or replace function traffic_private.require_admin()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (traffic_private.active_profile()).role is distinct from 'admin' then
    raise exception 'Administrator required' using errcode='42501';
  end if;
end $$;
create or replace function traffic_private.page_rank(p_page text)
returns integer language sql immutable set search_path='' as $$
  select v.rank from (values ('member-tools.html',0), ('admin.html',3),
    ('index.html',1),
    ('benming.html',1),
    ('renming.html',1),
    ('renming-query.html',1),
    ('zibai.html',1),
    ('dehu.html',2),
    ('fourtime.html',1),
    ('yongji.html',1),
    ('tongshu.html',2),
    ('taixuan.html',2),
    ('zhen-luma.html',2),
    ('wenchang.html',0),
    ('caiwei.html',0),
    ('taohua.html',0),
    ('buzhen.html',2),
    ('xicai-guihe.html',2),
    ('liufu.html',1),
    ('bajie-sanqi.html',2),
    ('longde-fude.html',2),
    ('xingnian.html',0),
    ('zibai-ymd.html',0),
    ('xuankong.html',2),
    ('daily-course.html',2),
    ('caiguan-shishen.html',2),
    ('benming-jishen.html',2),
    ('xuankong-date.html',1)
  ) as v(page,rank) where v.page=p_page
$$;
create or replace function public.traffic_ping(p_page text,p_event uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare p public.profiles; r integer; t timestamptz:=clock_timestamp();
begin
  p:=traffic_private.active_profile();
  r:=traffic_private.page_rank(p_page);
  if r is null or (p.role is distinct from 'admin' and
     r>case p.plan when 'permanent' then 2 when 'formal' then 1 when 'free' then 0 else -1 end) then
    raise exception 'Page not allowed' using errcode='42501';
  end if;
  insert into traffic_private.presence(member_id,seen_at,page) values(p.id,t,p_page)
    on conflict(member_id) do update set seen_at=excluded.seen_at,page=excluded.page
    where traffic_private.presence.seen_at<excluded.seen_at-interval '8 seconds' or p_event is not null;
  -- Admin's own use does not inflate member page-view statistics.
  if p_event is not null and p.role is distinct from 'admin' then
    insert into traffic_private.views(member_id,event_id,viewed_at,plan,page)
      values(p.id,p_event,t,p.plan,p_page) on conflict do nothing;
  end if;
end $$;
create or replace function public.traffic_online_count()
returns integer language plpgsql stable security definer set search_path='' as $$
begin
  perform traffic_private.active_profile();
  return (select count(*)::int from traffic_private.presence s join public.profiles p on p.id=s.member_id
    where s.seen_at>now()-interval '120 seconds' and p.status='active' and p.role is distinct from 'admin'
      and (p.starts_at is null or p.starts_at<=now()) and (p.expires_at is null or p.expires_at>now()));
end $$;
create or replace function public.traffic_admin_report(p_days integer default 7,p_plan text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Taipei')::date; start_at timestamptz; today_at timestamptz; result jsonb;
begin
  perform traffic_private.require_admin();
  if p_days is null or p_days not in (1,7,30,90) or p_plan is null or p_plan not in ('','free','formal','permanent') then
    raise exception 'Invalid filter' using errcode='22023';
  end if;
  start_at:=((d-p_days+1)::timestamp at time zone 'Asia/Taipei');
  today_at:=(d::timestamp at time zone 'Asia/Taipei');
  with all_views as (select * from traffic_private.views where p_plan='' or plan=p_plan),
  period as (select * from all_views where viewed_at>=start_at),
  active as (select s.member_id,s.seen_at,s.page,p.plan,p.email,p.display_name
    from traffic_private.presence s join public.profiles p on p.id=s.member_id
    where s.seen_at>now()-interval '120 seconds' and p.status='active' and p.role is distinct from 'admin'
      and (p.starts_at is null or p.starts_at<=now()) and (p.expires_at is null or p.expires_at>now())
      and (p_plan='' or p.plan=p_plan))
  select jsonb_build_object(
    'online',(select count(*) from active),'today',(select count(*) from all_views where viewed_at>=today_at),
    'total',(select count(*) from all_views),'pv',(select count(*) from period),
    'uv',(select count(distinct member_id) from period),
    'daily',(select coalesce(jsonb_agg(to_jsonb(z) order by z.day),'[]'::jsonb) from
      (select g.day::date as day,count(v.event_id) pv,count(distinct v.member_id) uv
       from generate_series((d-p_days+1)::timestamp,d::timestamp,interval '1 day') g(day)
       left join period v on (v.viewed_at at time zone 'Asia/Taipei')::date=g.day::date group by g.day) z),
    'ranking',(select coalesce(jsonb_agg(to_jsonb(z) order by z.pv desc,z.page),'[]'::jsonb) from
      (select page,count(*) pv,count(distinct member_id) uv from period group by page) z),
    'plans',(select coalesce(jsonb_agg(to_jsonb(z) order by z.plan),'[]'::jsonb) from
      (select plan,count(*) pv,count(distinct member_id) uv from period group by plan) z),
    'online_members',(select coalesce(jsonb_agg(to_jsonb(z) order by z.seen_at desc),'[]'::jsonb) from
      (select * from active order by seen_at desc limit 200) z)
  ) into result;
  return result;
end $$;
create or replace function public.traffic_admin_member(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform traffic_private.require_admin();
  select jsonb_build_object('id',p.id,'email',p.email,'name',p.display_name,
    'last_login',u.last_sign_in_at,'last_activity',s.seen_at,'last_page',s.page,
    'pv',(select count(*) from traffic_private.views v where v.member_id=p.id),
    'recent',(select coalesce(jsonb_agg(to_jsonb(z) order by z.viewed_at desc),'[]'::jsonb) from
      (select page,viewed_at,plan from traffic_private.views v where v.member_id=p.id order by viewed_at desc limit 30) z))
    into result from public.profiles p left join traffic_private.presence s on s.member_id=p.id
    left join auth.users u on u.id=p.id where p.id=p_member;
  return result;
end $$;
revoke all on all functions in schema traffic_private from public,anon,authenticated;
revoke all on function public.traffic_ping(text,uuid),public.traffic_online_count(),public.traffic_admin_report(integer,text),public.traffic_admin_member(uuid) from public,anon,authenticated;
grant execute on function public.traffic_ping(text,uuid),public.traffic_online_count(),public.traffic_admin_report(integer,text),public.traffic_admin_member(uuid) to authenticated;
commit;
