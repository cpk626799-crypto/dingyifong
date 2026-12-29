-- 僅在已關閉 Supabase 新註冊時使用。移除邀請限制，保留後台及原有會員。
begin;
set local lock_timeout = '3s';
drop trigger member_invitation_required on auth.users;
drop function membership_guard.consume();
commit;
