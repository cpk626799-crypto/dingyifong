import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.2/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

// Prevent Cloudflare branch previews from connecting to the live project.
if (location.hostname.endsWith('.dingyifong.pages.dev') &&
    new URL(SUPABASE_URL).hostname === 'qxcyilkzaayqrbcngrel.supabase.co') {
  document.documentElement.classList.remove('auth-pending');
  document.body.textContent = '此預覽版未連接正式會員資料。請使用獨立的測試專案。';
  throw new Error('Preview requires a staging Supabase project');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});
