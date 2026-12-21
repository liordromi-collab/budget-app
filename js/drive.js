// =====================================================================
//  drive.js — חיבור ל-Google Drive של המשתמש, בלי שרת ובלי ספריות חיצוניות.
//  ההרשאה היא drive.file: האפליקציה רואה רק קבצים שהיא עצמה יצרה.
//  ההתחברות היא מעבר לדף של גוגל וחזרה (OAuth, token בכתובת).
//  ה-token נשמר רק ב-sessionStorage (נמחק כשסוגרים את הלשונית) ופג אחרי שעה.
// =====================================================================
(function (root) {
  'use strict';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FILE_NAME = 'budget-app-data.vault.json';
  const TOKEN_KEY = 'budget-drive-token';
  const API = 'https://www.googleapis.com';

  // תמיד אותה כתובת (בלי index.html), כי גוגל דורשת התאמה מדויקת לכתובת שנרשמה
  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

  function token() {
    try {
      const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY));
      return t && t.expires > Date.now() + 60000 ? t.access : null;
    } catch (e) { return null; }
  }

  // מעבר לגוגל להתחברות. after = מה לעשות כשחוזרים (למשל 'sync').
  function signIn(clientId, after) {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('budget-drive-state', JSON.stringify({ state, after }));
    const q = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri(), response_type: 'token',
      scope: SCOPE, include_granted_scopes: 'true', state, prompt: 'select_account',
    });
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
  }

  // כשחוזרים מגוגל: לוקחים את ה-token מהכתובת ומנקים אותה מיד.
  // מחזיר את after אם ההתחברות הצליחה, null אם לא הייתה חזרה, או זורק שגיאה.
  function handleRedirect() {
    if (!location.hash || !/access_token=|error=/.test(location.hash)) return null;
    const p = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    const saved = JSON.parse(localStorage.getItem('budget-drive-state') || 'null');
    localStorage.removeItem('budget-drive-state');
    if (p.get('error')) throw new Error(p.get('error') === 'access_denied' ? 'ההתחברות בוטלה' : 'ההתחברות לגוגל נכשלה');
    if (!saved || saved.state !== p.get('state')) throw new Error('ההתחברות לא אומתה, נסו שוב');
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
      access: p.get('access_token'), expires: Date.now() + (+p.get('expires_in') || 3600) * 1000,
    }));
    return saved.after || 'connected';
  }

  function signOut() { sessionStorage.removeItem(TOKEN_KEY); }

  async function call(path, opts = {}) {
    const t = token();
    if (!t) { const e = new Error('צריך להתחבר שוב לגוגל'); e.needsSignIn = true; throw e; }
    const res = await fetch(API + path, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.headers || {}) } });
    if (res.status === 401) { signOut(); const e = new Error('צריך להתחבר שוב לגוגל'); e.needsSignIn = true; throw e; }
    if (!res.ok) throw new Error('שגיאה מגוגל דרייב (' + res.status + ')');
    return res;
  }

  async function findFile() {
    const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
    const r = await (await call(`/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=files(id,modifiedTime)`)).json();
    return r.files && r.files[0] || null;
  }

  async function download(id) {
    return (await call(`/drive/v3/files/${id}?alt=media`)).json();
  }

  async function upload(obj, id) {
    const body = JSON.stringify(obj);
    if (id) {
      await call(`/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
      return id;
    }
    const boundary = 'b' + Date.now();
    const meta = { name: FILE_NAME, mimeType: 'application/json', description: 'נתוני אפליקציית התקציב, מוצפנים בסיסמה' };
    const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    const r = await (await call('/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart,
    })).json();
    return r.id;
  }


  async function getFile(id) {
    return (await call(`/drive/v3/files/${id}?fields=id,modifiedTime,name`)).json();
  }

  // שיתוף הקובץ עם בן/בת הבית (גוגל שולחת לו/ה מייל). מותר רק על קובץ שהאפליקציה יצרה.
  async function share(id, email) {
    await call(`/drive/v3/files/${id}/permissions?sendNotificationEmail=true`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'writer', type: 'user', emailAddress: email }),
    });
  }

  // בחירת קובץ ששותף איתי, בחלון של גוגל (Google Picker).
  // הסקריפט של גוגל נטען רק ברגע הזה, לא בכל פתיחה של האפליקציה.
  function loadPickerScript() {
    if (root.google && root.google.picker) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://apis.google.com/js/api.js';
      s.onload = () => root.gapi.load('picker', { callback: resolve, onerror: () => reject(new Error('חלון הבחירה של גוגל לא נטען')) });
      s.onerror = () => reject(new Error('חלון הבחירה של גוגל לא נטען'));
      document.head.append(s);
    });
  }

  async function pickSharedFile({ apiKey, appId }, fileId) {
    const t = token();
    if (!t) { const e = new Error('צריך להתחבר שוב לגוגל'); e.needsSignIn = true; throw e; }
    await loadPickerScript();
    const g = root.google.picker;
    return new Promise(resolve => {
      const view = new g.DocsView(g.ViewId.DOCS).setMimeTypes('application/json').setMode(g.DocsViewMode.LIST);
      // מקישור הזמנה: מציגים רק את הקובץ הנכון. אחרת: חיפוש לפי השם.
      if (fileId && typeof view.setFileIds === 'function') view.setFileIds(fileId); else view.setQuery(FILE_NAME);
      const picker = new g.PickerBuilder()
        .addView(view)
        .setOAuthToken(t).setDeveloperKey(apiKey).setAppId(appId)
        .setLocale('iw').setTitle('בחרו את קובץ הנתונים ששותף איתכם')
        .setCallback(d => {
          if (d.action === g.Action.PICKED) resolve(d.docs[0].id);
          else if (d.action === g.Action.CANCEL) resolve(null);
        })
        .build();
      picker.setVisible(true);
    });
  }

  root.BudgetDrive = { signIn, signOut, handleRedirect, token: () => !!token(), findFile, getFile, download, upload, share, pickSharedFile, FILE_NAME };
})(window);
