"""Run from the repository root. All requests are fulfilled locally."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
mock = """
const rows = [
 {id:'a',role:'admin',status:'active',plan:'free'},
 {id:'b',role:'member',status:'pending',email:'test@example.org',plan:'free'},
 {id:'c',role:'member',status:'pending',plan:'formal'}
];
export const supabase={
 auth:{
 resetPasswordForEmail:async (email,options)=>{window.submitted={options};return {error:null}},
 exchangeCodeForSession:async code=>code==='mock-valid'?{data:{session:{user:{id:'b'}}}}:{error:true},
 getUser:async()=>({data:{user:{id:'b'}}}),
 updateUser:async()=>{window.changed=true;return {}},
 signOut:async()=>{},
 getSession:async()=>({data:{session:location.pathname.endsWith('admin.html')?{user:{id:'a'}}:null}}),
 signUp:async x=>{window.submitted=x;return {data:{}};},
 signInWithPassword:async x=>{window.submitted=x;return {error:{message:'test'}};}},
 from:()=>({select:()=>({order:async()=>({data:rows})})}),
 rpc:async (name,p)=>{
 if(name==='member_restorable')return {data:rows[1].status==='suspended'?['b']:[]};
 if(name==='member_invite')return {data:p.p_revoke?'revoked':'a'.repeat(32)};
 if(name==='member_review'){rows[1].status=p.p_restore?'pending':'suspended';return {data:p.p_ids.length}}
 }};
"""
enabled=False
def route(r):
    url=r.request.url.split('?')[0]
    if 'challenges.cloudflare.com/' in url:
        js="window.turnstile={render:(m,o)=>{window.verify=o.callback;return 'w'},reset:()=>{window.didReset=true}}"
    elif url.startswith('http://localhost/v2/'):
        f=Path(url.split('localhost/')[1])
        if f.name=='member-auth.js': js="document.documentElement.classList.remove('auth-pending')"
        elif f.name=='supabase-client.js': js=mock
        elif enabled and f.name=='access-settings.js': js="export const invitationSignup=true,turnstileSiteKey='mock'"
        elif f.is_file():return r.fulfill(path=str(f))
        else:return r.abort()
    else:return r.abort()
    r.fulfill(body=js,content_type='text/javascript')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
    p=browser.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(3000)
    p.route('**/*',route)
    p.on('dialog',lambda d:d.accept())
    def go(name):p.goto('http://localhost/v2/'+name+'.html')
    go('register')
    assert p.is_visible('#closedNotice') and not p.is_visible('#registerForm')
    enabled=True
    for page in ['register','login']:
        go(page)
        p.wait_for_function('!!window.verify')
        assert p.is_disabled('#'+page+'Submit')
        p.evaluate("window.verify('mock-proof')")
        for suffix,value in [('Email','test@example.org'),('Password','mock-password')]:
            p.fill('#'+page+suffix,value)
        if page=='register':
            p.fill('#registerName','測試')
            p.fill('#registerPassword2','mock-password')
            p.fill('#inviteCode','b'*32)
        p.click('#'+page+'Submit')
        assert p.evaluate('window.submitted.options.captchaToken')=='mock-proof'
        if page=='login':assert p.evaluate('window.didReset') and p.is_disabled('#loginSubmit')
        else:assert p.evaluate('window.submitted.options.data.invite_code')=='b'*32
    go('recover')
    p.wait_for_function('!!window.verify')
    assert p.is_disabled('#requestReset button')
    p.fill('#mail','test@example.org')
    p.evaluate("window.verify('mock-recovery')")
    p.click('#requestReset button')
    assert p.evaluate('window.submitted.options')==dict(captchaToken='mock-recovery',redirectTo='http://localhost/v2/recover')
    p.goto('http://localhost/v2/recover.html?code=invalid')
    assert not p.is_visible('#newPassword')
    p.goto('http://localhost/v2/recover.html?code=mock-valid')
    assert '?' not in p.url
    p.fill('#first','mock-password')
    p.fill('#second','mock-wrong')
    p.click('#newPassword button')
    assert not p.evaluate('!!window.changed')
    p.fill('#second','mock-password')
    p.click('#newPassword button')
    assert p.evaluate('window.changed') and not p.is_visible('#newPassword')
    print('PASS reset request, invalid code, mismatch and update')
    go('admin')
    p.fill('#studentMail','test@example.org')
    p.click('#issueCode')
    assert p.inner_text('#issueResult')=='a'*32
    p.click('#cancelCode')
    assert p.inner_text('#issueResult')=='已撤銷'
    assert p.locator('.reviewPick').count()==1
    p.click('#pickPending')
    p.click('#hold')
    p.check('[data-action=undo]')
    p.click('#undo')
    p.wait_for_selector('[data-action=hold]')
    assert not errors,errors
    print('PASS closed, signup, login retry, issue, revoke, select, suspend, restore')
    browser.close()
