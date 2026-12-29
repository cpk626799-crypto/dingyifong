-- 第一步：只安裝後台管理。不要同時執行原 membership.sql。註冊維持關閉。
begin;
do $check$
begin
 if not exists (select from pg_class where oid='public.profiles'::regclass and relrowsecurity) then
  raise exception 'profiles RLS disabled: stop and review';
 end if;
 perform id,email,display_name,role,status,plan,starts_at,expires_at,updated_at,created_at
 from public.profiles limit 0;
 if not exists (select from public.profiles where role='admin' and status='active'
 and (starts_at is null or starts_at<=now()) and (expires_at is null or expires_at>now())) then
  raise exception 'no active administrator';
 end if;
 if to_regnamespace('membership_guard') is not null then
  raise exception 'membership_guard exists: do not reinstall';
 end if;
end $check$;
create schema membership_guard;
revoke all on schema membership_guard from public, anon, authenticated;
create table membership_guard.invites (
 email text primary key, digest bytea not null unique, issued_by uuid not null,
 expires_at timestamptz not null, used_at timestamptz
);
create table membership_guard.actions (
 event_id bigint generated always as identity primary key,
 actor uuid not null, target uuid not null, action text not null,
 changed_at timestamptz not null, recorded_at timestamptz not null default now()
);
create index on membership_guard.actions(target,event_id desc);
revoke all on all tables in schema membership_guard from public, anon, authenticated;

create function membership_guard.require_admin() returns void
language plpgsql set search_path='' as $$
begin
 if not exists (select 1 from public.profiles where id=auth.uid() and role='admin'
 and status='active' and (starts_at is null or starts_at<=now())
 and (expires_at is null or expires_at>now())) then
   raise exception 'admin required';
 end if;
end $$;

create function public.member_invite(p_email text, p_revoke boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare
 mail text := lower(btrim(p_email));
 code text := replace(gen_random_uuid()::text,'-','');
begin
 perform membership_guard.require_admin();
 if mail is null or length(mail)>254 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
   raise exception 'invalid email';
 end if;
 if p_revoke then
   delete from membership_guard.invites where email=mail and used_at is null;
   if not found then raise exception 'no unused invite'; end if;
   return 'revoked';
 end if;
 if exists(select 1 from auth.users where lower(email)=mail) then raise exception 'already registered'; end if;
 insert into membership_guard.invites values (mail,sha256(convert_to(code,'UTF8')),auth.uid(),now()+interval '72 hours',null)
 on conflict(email) do update set digest=excluded.digest,issued_by=excluded.issued_by,
 expires_at=excluded.expires_at,used_at=null;
 return code;
end $$;

create function public.member_review(p_ids uuid[],p_restore boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare
 target_id uuid;
 stamp timestamptz;
 action_name text := case when p_restore then 'restore' else 'suspend' end;
begin
 perform membership_guard.require_admin();
 if p_restore is null or coalesce(cardinality(p_ids),0) not between 1 and 100 then
   raise exception 'invalid selection';
 end if;
 for target_id in select unnest(p_ids) order by 1 loop
   perform 1 from public.profiles p where p.id=target_id and p.id<>auth.uid()
     and p.role::text in ('member','user','student') and p.plan='free'
     and p.starts_at is null and p.expires_at is null
     and ((p_restore and p.status='suspended') or (not p_restore and p.status='pending'))
     for update;
   if not found then raise exception 'selection changed'; end if;
   if p_restore and not exists(
    select 1 from public.profiles p join membership_guard.actions a on a.target=p.id
    where p.id=target_id and a.action='suspend' and a.changed_at=p.updated_at
    and a.event_id=(select max(event_id) from membership_guard.actions where target=target_id)
   ) then raise exception 'not batch suspended'; end if;
   if p_restore then
     update public.profiles set status='pending',updated_at=clock_timestamp() where id=target_id returning updated_at into strict stamp;
   else
     update public.profiles set status='suspended',updated_at=clock_timestamp() where id=target_id returning updated_at into strict stamp;
   end if;
   insert into membership_guard.actions(actor,target,action,changed_at) values(auth.uid(),target_id,action_name,stamp);
 end loop;
 return cardinality(p_ids);
end $$;
create function public.member_restorable() returns setof uuid
language plpgsql security definer set search_path='' as $$
begin
 perform membership_guard.require_admin();
 return query select p.id from public.profiles p join lateral (
 select action,changed_at from membership_guard.actions where target=p.id order by event_id desc limit 1
 ) a on a.changed_at=p.updated_at where a.action='suspend' and p.status='suspended';
end $$;
revoke all on all functions in schema membership_guard from public,anon,authenticated;
revoke all on function public.member_invite(text,boolean), public.member_review(uuid[],boolean),public.member_restorable() from public,anon,authenticated;
grant execute on function public.member_invite(text,boolean), public.member_review(uuid[],boolean),public.member_restorable() to authenticated;
alter table membership_guard.invites enable row level security;
alter table membership_guard.actions enable row level security;
notify pgrst, 'reload schema';
commit;

select f as function_name,
 has_function_privilege('authenticated',to_regprocedure('public.'||f),'execute') as signed_in,
 has_function_privilege('anon',to_regprocedure('public.'||f),'execute') as anonymous
from (values ('member_restorable()'),('member_invite(text,boolean)'),('member_review(uuid[],boolean)')) t(f);

