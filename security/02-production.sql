-- 僅供此專案 01-admin.sql 安裝後使用。維持註冊關閉。
-- 整個專案新增帳號均需信箱及邀請碼，包含管理端與第三方登入首次建帳。
begin;
set local lock_timeout = '3s';
do $check$
begin
 if not exists (select 1 from pg_trigger where tgrelid='auth.users'::regclass
  and tgname='on_auth_user_created' and tgfoid='public.handle_new_user()'::regprocedure
  and tgtype=5 and tgenabled in ('O','A'))
 or exists (select 1 from pg_trigger where tgrelid='auth.users'::regclass
  and not tgisinternal and (tgtype & 4)<>0 and tgname<>'on_auth_user_created') then
  raise exception 'Unexpected user creation triggers';
 end if;
 perform email,digest,expires_at,used_at from membership_guard.invites limit 0;
 if exists(select 1 from membership_guard.invites where used_at is null and expires_at>now()) then
  raise exception 'Revoke outstanding test invites before installing';
 end if;
end $check$;
create function membership_guard.consume() returns trigger
language plpgsql security definer set search_path='' as $$
declare code text := lower(btrim(new.raw_user_meta_data->>'invite_code'));
begin
 if code is null or code !~ '^[0-9a-f]{32}$' then raise exception 'invite required'; end if;
 update membership_guard.invites set used_at=clock_timestamp()
 where email=lower(btrim(new.email)) and digest=sha256(convert_to(code,'UTF8'))
 and used_at is null and expires_at>clock_timestamp();
 if not found then raise exception 'invite required'; end if;
 new.raw_user_meta_data := new.raw_user_meta_data - 'invite_code';
 return new;
end $$;
revoke all on function membership_guard.consume() from public,anon,authenticated;
create trigger member_invitation_required before insert on auth.users
 for each row execute function membership_guard.consume();
commit;

select tgname, tgenabled, pg_get_triggerdef(oid) as definition
from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal order by tgname;
