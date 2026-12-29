-- 測試專案專用。此步驟會限制整個專案的所有新增帳號。請先檢查其他登入方式。
begin;
create function membership_guard.consume() returns trigger
language plpgsql security definer set search_path='' as $$
declare code text := lower(btrim(new.raw_user_meta_data->>'invite_code'));
begin
 update membership_guard.invites set used_at=clock_timestamp()
 where email=lower(btrim(new.email)) and digest=sha256(convert_to(code,'UTF8'))
 and used_at is null and expires_at>clock_timestamp();
 if not found then raise exception 'invite required'; end if;
 new.raw_user_meta_data := jsonb_build_object('display_name',left(new.raw_user_meta_data->>'display_name',60));
 return new;
end $$;
create trigger member_invitation_required before insert on auth.users
 for each row execute function membership_guard.consume();

revoke all on function membership_guard.consume() from public,anon,authenticated;
commit;
