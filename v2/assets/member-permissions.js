// 2027-01-01：依老師確認的學生、付費會員及 VIP 權限設定。
// 新功能需先指定一般、正式會員的開放範圍，再加入本表。
export const PERMISSIONS_VERSION = '20270101-explanation-accounts';
export const MEMBER_HOME = 'member-tools.html';
export const PLAN_LABELS = Object.freeze({
  free: '一般（學生）',
  formal: '正式（付費會員）',
  permanent: '永久（VIP）'
});

export const PAGE_PERMISSIONS = Object.freeze(Object.fromEntries([
  ['index.html', '流年祿馬貴人', 'formal'],
  ['benming.html', '個人流年祿馬貴人', 'formal'],
  ['renming.html', '六十甲子人命擇日', 'formal'],
  ['renming-query.html', '六十甲子年命擇日查詢', 'formal'],
  ['zibai.html', '流年紫白查詢', 'formal'],
  ['zibai-ymd.html', '流年・流月・流日紫白飛星查詢', 'free'],
  ['dehu.html', '逐日的呼查詢', 'permanent'],
  ['fourtime.html', '四大吉時月表', 'formal'],
  ['yongji.html', '永吉造命課', 'formal'],
  ['tongshu.html', '通書六十甲子造命', 'permanent'],
  ['taixuan.html', '太玄甲子數查詢', 'permanent'],
  ['zhen-luma.html', '真祿馬貴人', 'permanent'],
  ['wenchang.html', '文昌', 'free'],
  ['caiwei.html', '財位', 'free'],
  ['taohua.html', '桃花位', 'free'],
  ['buzhen.html', '流年佈陣用日', 'permanent'],
  ['xicai-guihe.html', '喜財貴人鶴神方位查詢', 'permanent'],
  ['caiguan-shishen.html', '財・官・十神相配查詢', 'permanent'],
  ['liufu.html', '六富日查詢', 'formal'],
  ['longde-fude.html', '龍德福德定局', 'permanent'],
  ['xingnian.html', '行年干支・方位查詢', 'free'],
  ['daily-course.html', '用事日課查詢', 'permanent'],
  ['benming-jishen.html', '本命祿馬貴人文昌天官到方查詢', 'permanent'],
  ['xuankong-date.html', '三元玄空擇日（玄空大卦擇日法）', 'formal'],
  ['bajie-sanqi.html', '八節三奇', 'permanent'],
  ['xuankong.html', '玄空飛星', 'permanent'],
  ['liunian-rules.html', '流年法說明', 'permanent'],
  ['benming-rules.html', '個人流年法說明', 'permanent'],
  ['renming-rules.html', '人命擇日說明', 'permanent'],
  ['rules.html', '本版採用規則', 'permanent'],
  ['dehu-rules.html', '的呼規則', 'permanent']
].map(([file, label, minimumPlan]) => [file, Object.freeze({ label, minimumPlan })])));

// 說明專區僅允許指定帳號；以摘要比對，避免在公開原始碼列出 Email。
const EXPLANATION_PAGES = new Set([
  'liunian-rules.html', 'benming-rules.html', 'renming-rules.html',
  'rules.html', 'dehu-rules.html'
]);
const EXPLANATION_EMAIL_HASHES = new Set([
  'dcdf341988d99e02269d20cbcdc2c0109412077b2d84a1808243e497bbb93fc4',
  '5bfcbbd797a94748b72c25a202f5f7bece889950d1489789e652d19c98f4ca7e'
]);

export function isExplanationPage(page) {
  return EXPLANATION_PAGES.has(canonicalPage(page));
}

export async function isExplanationEmail(email) {
  if (typeof email !== 'string' || !globalThis.crypto?.subtle) return false;
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
    const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
    return EXPLANATION_EMAIL_HASHES.has(hash);
  } catch {
    return false;
  }
}

const PLAN_RANK = Object.freeze({ free: 0, formal: 1, permanent: 2 });
const LEGACY_PAGES = Object.freeze({
  'jishi.html': 'fourtime.html',
  'extended-tools.html': MEMBER_HOME
});

export function canonicalPage(page) {
  return Object.hasOwn(LEGACY_PAGES, page) ? LEGACY_PAGES[page] : page;
}

export function accountRestriction(profile, now = Date.now()) {
  if (!profile) return 'profile';
  if (profile.status !== 'active') return profile.status || 'pending';
  const starts = profile.starts_at ? new Date(profile.starts_at).getTime() : null;
  const expires = profile.expires_at ? new Date(profile.expires_at).getTime() : null;
  if (Number.isNaN(starts) || Number.isNaN(expires)) return 'profile';
  if (starts !== null && starts > now) return 'not_started';
  if (expires !== null && expires <= now) return 'expired';
  return null;
}

export function canAccessPage(profile, page, now = Date.now()) {
  if (accountRestriction(profile, now)) return false;
  page = canonicalPage(page);
  if (isExplanationPage(page)) return profile.explanationAccess === true;
  if (page === 'admin.html') return profile.role === 'admin';
  if (profile.role === 'admin' || profile.plan === 'permanent') return true;
  if (!Object.hasOwn(PLAN_RANK, profile.plan)) return false;
  if (page === MEMBER_HOME) return true;
  const rule = Object.hasOwn(PAGE_PERMISSIONS, page) ? PAGE_PERMISSIONS[page] : null;
  return Boolean(rule) && PLAN_RANK[profile.plan] >= PLAN_RANK[rule.minimumPlan];
}

export function denialMessage(profile, page) {
  if (isExplanationPage(page)) return '說明專區僅供指定帳號使用';
  if (page === 'admin.html') return '僅供管理員使用';
  if (['longde-fude.html', 'daily-course.html', 'benming-jishen.html'].includes(canonicalPage(page))) return '僅供 VIP 會員使用';
  // 一般會員沿用老師指定的警示文字。
  if (profile?.plan === 'free') return '僅供正式會員使用';
  if (PAGE_PERMISSIONS[canonicalPage(page)]?.minimumPlan === 'permanent') {
    return '僅供永久（VIP）會員使用';
  }
  return '此會員等級尚未開通本項功能';
}

