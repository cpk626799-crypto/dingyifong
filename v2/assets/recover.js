import { supabase } from './supabase-client.js';
import { turnstileSiteKey } from './access-settings.js';
import { challenge } from './challenge.js';

const request = document.querySelector('#requestReset');
const change = document.querySelector('#newPassword');
const message = text => { document.querySelector('#note').textContent = text; };
const params = new URLSearchParams(location.search);
const code = params.get('code');
const failed = params.has('error') || location.hash.length > 0;
history.replaceState(null, '', location.pathname);

function ask(text) {
  if (!turnstileSiteKey) return message('此入口尚未開放密碼重設，請聯絡丁老師。');
  message(text);
  request.hidden = false;
  const gate = challenge(request, 'recovery', message);
  request.onsubmit = async event => {
    event.preventDefault();
    const captchaToken = gate.take();
    if (!captchaToken) return;
    const redirectTo = new URL('recover',location.href).href;
    try {
      const result = await supabase.auth.resetPasswordForEmail(document.querySelector('#mail').value.trim(), {captchaToken, redirectTo});
      if (result.error) throw result.error;
      request.hidden = true;
      message('若此信箱符合重設條件，您將收到重設信。請檢查收件匣與垃圾郵件。');
    } catch {
      message('目前無法寄送，請稍後再試。');
      gate.reset();
    }
  };
}

async function start() {
  if (!code && !failed) return ask('完成驗證後即可申請重設信。');
  try {
    if (failed || !code) throw Error();
    const {data,error} = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data?.session?.user?.id) throw Error();
    const uid = data.session.user.id;
    message('請設定至少 8 個字元的新密碼。');
    change.hidden = false;
    change.onsubmit = async event => {
      event.preventDefault();
      const password = document.querySelector('#first').value;
      if (password !== document.querySelector('#second').value) return message('兩次輸入的密碼不一致。');
      const button = change.querySelector('button');
      button.disabled = true;
      try {
        const current = await supabase.auth.getUser();
        if (current.data?.user?.id !== uid) throw Error();
        const result = await supabase.auth.updateUser({password});
        if (result.error) throw result.error;
        change.reset();
        change.hidden = true;
        message('密碼已更新，請返回登入頁使用新密碼。');
        await supabase.auth.signOut({scope:'local'}).catch(() => {});
      } catch {
        message('無法更新。請確認密碼符合規定，或重新申請重設信。');
        button.disabled = false;
      }
    };
  } catch {
    ask('連結失效或瀏覽器不符，請在原瀏覽器開啟最新的信件，或重新申請。');
  }
}
start();
