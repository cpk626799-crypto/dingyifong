import { turnstileSiteKey as sitekey } from './access-settings.js';

export function challenge(form, action, message) {
  const button = form.querySelector('button[type=submit]');
  // Existing login stays available until native CAPTCHA is configured.
  if (!sitekey && action === 'login') return { take: () => undefined, reset() {} };
  button.disabled = true;
  const mount = document.createElement('div');
  button.before(mount);
  let token, id, busy = false;
  function invalidate() {
    token = undefined;
    button.disabled = true;
  }
  function failure() {
    invalidate();
    message('人機驗證未完成，請重新整理後再試。', 'error');
  }
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onerror = failure;
  script.onload = () => {
    try {
      id = window.turnstile.render(mount, {
        sitekey, action, size: 'flexible', theme: 'dark', language: 'auto',
        callback(value) { token = value; button.disabled = busy; },
        'expired-callback': invalidate, 'error-callback': failure, 'timeout-callback': invalidate
      });
    } catch { failure(); }
  };
  document.head.append(script);
  return {
    take() {
      if (!token || busy) return null;
      busy = true;
      const value = token;
      invalidate();
      return value;
    },
    reset() {
      busy = false;
      invalidate();
      if (id != null) window.turnstile.reset(id);
    }
  };
}
