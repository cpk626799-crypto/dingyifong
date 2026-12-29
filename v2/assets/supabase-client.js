import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

// Prevent Cloudflare branch previews from connecting to the live project.
if (location.hostname.endsWith('.dingyifong.pages.dev') &&
    new URL(SUPABASE_URL).hostname === 'qxcyilkzaayqrbcngrel.supabase.co') {
  document.documentElement.classList.remove('auth-pending');
  document.body.textContent = '此預覽版未連接正式會員資料。請使用獨立的測試專案。';
  throw new Error('Preview requires a staging Supabase project');
}

// The verifier must survive opening the email in a new tab. Keep the
// resulting recovery session in this page only, separate from normal login.
const memory = new Map();
const recoveryStorage = {
  getItem(key) {
    return key.endsWith('-code-verifier') ? localStorage.getItem(key) : memory.get(key) ?? null;
  },
  setItem(key, value) {
    if (key.endsWith('-code-verifier')) localStorage.setItem(key, value);
    else memory.set(key, value);
  },
  removeItem(key) {
    if (key.endsWith('-code-verifier')) localStorage.removeItem(key);
    else memory.delete(key);
  }
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: document.getElementById('requestReset') ? {
    storageKey: 'ts-member-recovery',
    storage: recoveryStorage,
    flowType: 'pkce',
    detectSessionInUrl: false,
    autoRefreshToken: false,
    persistSession: true
  } : {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});
