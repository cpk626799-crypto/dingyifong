import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {PAGE_PERMISSIONS,accountRestriction,canAccessPage,canonicalPage} from '../v2/assets/member-permissions.js';
const student=['wenchang.html','caiwei.html','taohua.html','zibai-ymd.html','xingnian.html'];
const paid=[...student,'index.html','benming.html','renming.html','renming-query.html','zibai.html','fourtime.html','yongji.html','liufu.html'];
const profile=plan=>({role:'member',status:'active',plan,starts_at:null,expires_at:null});
test('three membership plans enforce the agreed feature matrix',()=>{
 for(const plan of ['free','formal','permanent']) for(const page of Object.keys(PAGE_PERMISSIONS)){
  const expected=plan==='free'?student.includes(page):plan==='formal'?paid.includes(page):true;
  assert.equal(canAccessPage(profile(plan),page),expected,`${plan}: ${page}`);
 }
 assert.equal(canAccessPage(profile('free'),'jishi.html'),false);
 assert.equal(canonicalPage('jishi.html'),'fourtime.html');
 assert.equal(canAccessPage({...profile('free'),role:'admin'},'benming-jishen.html'),true);
 assert.equal(canAccessPage(profile('permanent'),'admin.html'),false);
});
test('inactive, future and expired members remain blocked',()=>{
 const now=Date.parse('2027-01-01T00:00:00Z');
 for(const [changes,reason] of [[{status:'pending'},'pending'],[{status:'suspended'},'suspended'],[{starts_at:'2027-01-02'},'not_started'],[{expires_at:'2027-01-01'},'expired']]){
  const p={...profile('permanent'),...changes}; assert.equal(accountRestriction(p,now),reason);assert.equal(canAccessPage(p,'xingnian.html',now),false);
 }
});
test('homepage cards match the access table and Xingnian is in 佈陣專區',()=>{
 const home=readFileSync(new URL('../v2/member-tools.html',import.meta.url),'utf8');
 const cards=[...home.matchAll(/class="tool(?: [^"]*)?" href="([^"]+)"/g)].map(m=>m[1].split('#')[0]);
 assert.deepEqual(cards.sort(),Object.keys(PAGE_PERMISSIONS).sort());
 assert(home.indexOf('id="group-02"')<home.indexOf('class="tool xingnian-entry"'));
 assert(home.indexOf('class="tool xingnian-entry"')<home.indexOf('id="group-03"'));
});
test('member pages load the current access guard',()=>{
 const dir=new URL('../v2/',import.meta.url);
 for(const page of readdirSync(dir).filter(n=>n.endsWith('.html')&&!['login.html','register.html','verify.html','pending.html','recover.html'].includes(n))){
  const html=readFileSync(new URL(page,dir),'utf8');assert.match(html,/class="auth-pending"/,page);assert.match(html,/assets\/member-auth\.js\?v=20270101-member-tiers/,page);
 }
});
