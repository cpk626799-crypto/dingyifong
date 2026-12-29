# 會員站安全升級｜測試與啟用

本分支不自動變更 Supabase 或 Cloudflare。先維持正式專案關閉 Allow new users to sign up，保持 Confirm email 開啟。申訴與部署各自處理。請勿透過預覽網域收集真實帳密。

## 測試環境

1. 準備獨立的 Supabase 測試專案，使用與正式站相同的 profiles 結構、RLS、建立資料觸發器與假會員。先建立有效的 admin 帳號。確認會員無法自行修改角色或狀態，只有管理員能讀取全名單。確認新會員預設 pending、free，角色為 member、user 或 student。其他角色不納入批次。
2. 在測試專案 SQL Editor 執行 security/membership.sql 一次。這個 Auth 新增觸發器會涵蓋整個專案，包含後台建立帳號、OAuth、匿名註冊及其他應用。若有共用專案或其他註冊流程，先暫停部署，另行評估。它只保留新帳號的 display_name，既有會員不受這個觸發器影響。邀請碼在建立帳號時消耗，未驗證者需使用既有帳號完成驗證。不要將邀請碼放進網址或日誌。
3. 僅在測試部署替換 v2/assets/supabase-config.js 為測試 URL 與 publishable key。分支預覽若仍指向正式專案，會員模組會停止。請用 Cloudflare Access 限制預覽，測試設定不可合入正式站。設定 Auth Site URL 和精確的 verify.html 回跳網址，寄信使用測試信箱。
4. Cloudflare Turnstile 建立 Managed 元件，僅允許測試主機。在 v2/assets/access-settings.js 填入公開 Site Key。Secret Key 僅填入 Supabase Authentication → Bot and Abuse Protection → CAPTCHA → Turnstile。禁止將 Secret Key 或 service_role 金鑰放入 GitHub 或聊天。先部署前端，再啟用後端驗證，確認管理員登入成功。專案若有其他登入或忘記密碼表單也須送出 captchaToken，需逐一驗證後才可上線。
5. 確認驗證啟用與 SQL 生效，再把測試版 invitationSignup 設為 true，最後才開啟測試專案 Allow new users to sign up。前端開關只控制畫面。確認缺驗證或缺邀請碼都無法註冊，正常受邀者可收到信、驗證並等候人工核准。核對實際寄信、邀請碼重用、帳號復原、一般與付費會員登入。若 SQL 失敗，保持註冊關閉。
6. 待網站安全確認、警告解除及整合驗收後，才在正式環境備份並依同一順序切換，使用正式主機與獨立正式金鑰。若需回退，先關閉註冊，協調停用後端 CAPTCHA 及還原前端。保持邀請限制和稽核資料，必要時在關閉註冊下由資料庫管理員執行 DROP TRIGGER IF EXISTS member_invitation_required ON auth.users。不要直接刪除會員。

## 管理員操作

- 在會員管理的「學員邀請與批次審核」輸入信箱，產生後選取並複製邀請碼，私下交付。沒有自動寄邀請碼。限 72 小時，同信箱重發會取代舊碼，亦可撤銷。資料庫僅存摘要。
- 先核對名單、儲存單筆編輯，再篩選及勾選。每批最多 100 人，範圍限目前載入並篩選出的未設定日期、一般方案的待審核會員。不按姓名或國籍自動判斷。確認對話框後整批處理，若資格改變整批取消。
- 在已停權名單勾選由此功能停權且未再編輯的帳號，可還原至待審核。此功能變更 profiles.status，保留 Auth 帳號及資料，不會撤銷登入工作階段。資料權限仍需由 RLS 強制。資料庫稽核表為 membership_guard.actions。

## 本機測試

在專案根目錄執行。Node 需安裝 @electric-sql/pglite，Python 需 Playwright 及 Chromium，可用 CHROMIUM 指定瀏覽器路徑。

    node security/test.mjs
    python security/browser.py

僅用模擬 Auth 與測試資料，瀏覽器測試攔截全部請求。未驗證線上金鑰、實際郵件及正式資料庫結構。

## 重設密碼與正式環境切換

- 登入頁的「忘記密碼」使用 recover.html。申請信件必須有 Turnstile 憑證。採 PKCE，請以相同瀏覽器和裝置開啟最新郵件。驗證用的暫存值跨分頁保留，重設工作階段只放在該頁記憶體。
- 先依實際發布目錄核對 Authentication → URL Configuration。若登入頁是 /login，回跳路徑為 /recover。若登入頁是 /v2/login，回跳路徑為 /v2/recover。只加入實際使用的 HTTPS 完整網址。驗證信則核對同目錄的 verify.html。正式站不要將預覽主機通配符加入允許清單。
- access-settings.js 已填正式網域的公開金鑰。測試請單獨設定測試主機與測試金鑰。真實環境需驗證郵件樣板、回跳、過期、重複使用與更新密碼後重新登入。瀏覽器自動測試以模擬 SDK 及元件執行，不能取代實際整合驗收。
