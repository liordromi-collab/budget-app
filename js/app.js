// =====================================================================
//  app.js — המסך: לשוניות (סיכום מול יעד, לפי קטגוריה, תנועות, לבדיקה),
//  העלאת קבצים והגדרות.
// =====================================================================
(function () {
  'use strict';
  const C = window.BudgetCore;
  const K = window.BudgetClassify;
  let S = BudgetSettings.load();
  const env = { domParser: new DOMParser(), pdfjsLib: window.pdfjsLib };

  // ---------- עזרים ----------
  const $ = sel => document.querySelector(sel);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;   // textContent: בטוח, לא מריץ קוד מתוך שמות בתי עסק
    return e;
  };
  const ils = a => C.formatILS(a);
  const ilsShort = a => C.formatILS(Math.round(a / 100) * 100).replace('.00', '');
  const accountName = id => (S.accounts.find(a => a.id === id) || {}).name || id;
  const cat = id => S.categories.find(c => c.id === id);
  const catName = id => (cat(id) || {}).name || 'לא מסווג';
  const showDate = iso => iso ? iso.split('-').reverse().join('/') : '';
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const monthName = ym => { const [y, m] = ym.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
  const shortMonth = ym => MONTHS[+ym.split('-')[1] - 1];
  const TYPE_LABEL = { fixed: 'קבועה', bimonthly: 'דו-חודשית', variable: 'משתנה הכרחית', discretionary: 'רשות', annual: 'שנתית', savings: 'חיסכון', internal: 'העברה פנימית', income: 'הכנסה' };
  const EXPENSE_TYPES = ['fixed', 'bimonthly', 'variable', 'discretionary', 'annual'];
  const isExpenseCat = c => c && EXPENSE_TYPES.includes(c.type);

  // ---------- מצב ----------
  let all = [], statements = [], months = [], current = null, tab = 'summary';
  let cls = new Map();   // מזהה תנועה -> תוצאת סיווג

  function classifyAll() {
    cls = new Map(all.map(t => [t.id, K.classify(t, S)]));
  }
  const catOf = t => (cls.get(t.id) || {}).category || null;

  // סכום "נטו" של תנועה מבחינת קטגוריה: הוצאה חיובית, זיכוי מוריד.
  const signedOut = t => t.direction === 'out' ? t.amount : -t.amount;

  // מחשב לחודש: סכום לכל קטגוריה, הכנסות, הוצאות, חיסכון
  function monthTotals(m) {
    const byCat = {};
    let income = 0, expenses = 0, saved = 0;
    for (const t of all) {
      if (t.month !== m || t.kind !== 'regular') continue;
      const id = catOf(t);
      const c = cat(id);
      if (!c) {                          // לא מסווג
        const key = t.direction === 'in' ? '_unknown_in' : '_unknown_out';
        byCat[key] = (byCat[key] || 0) + t.amount;
        if (t.direction === 'in') income += t.amount; else expenses += t.amount;
        continue;
      }
      if (c.type === 'internal') continue;
      if (c.type === 'income') { const v = -signedOut(t); byCat[id] = (byCat[id] || 0) + v; income += v; continue; }
      const v = signedOut(t);
      byCat[id] = (byCat[id] || 0) + v;
      if (c.type === 'savings') saved += v; else expenses += v;
    }
    return { byCat, income, expenses, saved, left: income - expenses };
  }

  async function reload() {
    all = await BudgetStorage.getTransactions();
    statements = await BudgetStorage.getStatements();
    months = [...new Set(all.map(t => t.month))].sort();
    if (!months.includes(current)) current = months[months.length - 1] || null;
    classifyAll();
    render();
  }

  // ---------- ציור ----------
  function render() {
    const has = all.length > 0;
    $('#welcome').hidden = has;
    if (has) $('#join-card').hidden = true;
    $('#dashboard').hidden = !has;
    if (!has) return;

    const idx = months.indexOf(current);
    $('#prev-month').disabled = idx <= 0;
    $('#next-month').disabled = idx >= months.length - 1;
    $('#month-label').textContent = monthName(current);
    const lastDate = all.filter(t => t.month === current).map(t => t.date).sort().pop();
    $('#month-coverage').textContent = idx === months.length - 1 && lastDate ? `נתונים עד ${showDate(lastDate)}` : '';

    const reviewCount = all.filter(t => t.kind === 'regular' && (cls.get(t.id) || {}).review).length;
    $('#review-count').textContent = reviewCount ? String(reviewCount) : '';
    $('#review-count').hidden = !reviewCount;

    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach(p => { p.hidden = p.dataset.panel !== tab; });
    ({ summary: renderSummary, categories: renderCategories, transactions: renderTransactions, review: renderReview })[tab]();
  }

  function statusCell(actual, target, c, twoMonth) {
    const td = el('td', 'bar-col');
    if (!target) { td.append(el('span', 'hint', 'בלי יעד')); return td; }
    // דו-חודשי: משווים את החודשיים האחרונים ליעד של חודשיים, כדי שחיוב כל חודשיים לא ייראה כחריגה
    const a = c.type === 'bimonthly' ? twoMonth : actual;
    const t = c.type === 'bimonthly' ? target * 2 : target;
    const pct = a / t;
    const savings = c.type === 'savings';
    const over = !savings && pct > 1.01;            // סטייה של עד 1% לא נחשבת חריגה
    const wrap = el('div', 'status');
    const track = el('div', 'status-track');
    // בתוך היעד = ירוק (תקין). חריגה = אדום. חיסכון שעוד לא הגיע ליעד = אפור.
    const state = savings ? (pct >= 1 ? 'ok' : 'pending') : over ? 'over' : 'ok';
    const fill = el('div', 'status-fill ' + state);
    fill.style.width = Math.min(100, Math.round(pct * 100)) + '%';
    track.append(fill);
    const label = savings ? (pct >= 1 ? '✓ היעד הושג' : `${Math.round(pct * 100)}% מהיעד`)
      : over ? `חריגה ${Math.round((pct - 1) * 100)}%` : `✓ תקין · ${Math.round(pct * 100)}%`;
    wrap.append(track, el('span', 'status-label ' + state, label));
    if (c.type === 'bimonthly') wrap.title = 'תשלום דו-חודשי: מושווה לחודשיים האחרונים מול יעד של חודשיים';
    td.append(wrap);
    return td;
  }

  function renderSummary() {
    const cur = monthTotals(current);
    const allTotals = months.map(monthTotals);
    const avg = key => allTotals.reduce((s, m) => s + (m.byCat[key] || 0), 0) / months.length;
    const prevMonth = months[months.indexOf(current) - 1];
    const prev = prevMonth ? monthTotals(prevMonth) : { byCat: {} };

    $('#hero-left').textContent = ils(cur.left);
    $('#hero-left').className = 'hero-value ' + (cur.left >= 0 ? 'in' : 'neg');
    $('#hero-in').textContent = ils(cur.income);
    $('#hero-out').textContent = ils(cur.expenses);
    $('#hero-saved').textContent = ils(cur.saved);
    $('#avg-note').textContent = `ממוצע של ${months.length} חודשים (${months.map(shortMonth).join(', ')}). תשלומים דו-חודשיים מושווים ליעד של חודשיים, ולא נחשבים חריגה.`;

    const rows = [];
    let tTarget = 0, tActual = 0, tAvg = 0;
    const expenseCats = S.categories.filter(c => isExpenseCat(c) || c.type === 'savings');
    for (const c of expenseCats) {
      const actual = cur.byCat[c.id] || 0;
      const average = avg(c.id);
      if (!actual && !average && !c.target) continue;
      const tr = el('tr', c.type === 'savings' ? 'savings-row' : '');
      const name = el('td');
      const link = el('button', 'cat-link', c.name); link.type = 'button';
      link.addEventListener('click', () => { const sel = $('#cat-select'); if (!sel.options.length) fillCategorySelect(sel); sel.value = c.id; tab = 'categories'; render(); });
      name.append(link, el('span', 'type-tag', TYPE_LABEL[c.type]));
      const gap = c.target ? actual - c.target : null;
      const gapTd = el('td', 'num ' + (gap === null || c.type === 'savings' || c.type === 'bimonthly' ? '' : gap > c.target * 0.01 ? 'over' : 'ok'), gap === null ? '—' : (gap > 0 ? '+' : '') + ilsShort(gap));
      tr.append(name, el('td', 'num', c.target ? ilsShort(c.target) : '—'), el('td', 'num strong', ilsShort(actual)),
        el('td', 'num muted', ilsShort(average)), gapTd,
        statusCell(actual, c.target, c, actual + (prev.byCat[c.id] || 0)));
      rows.push(tr);
      if (c.type !== 'savings') { tTarget += c.target || 0; tActual += actual; tAvg += average; }
    }
    if (cur.byCat._unknown_out || avg('_unknown_out')) {
      const tr = el('tr', 'unknown-row');
      const name = el('td');
      const link = el('button', 'cat-link', 'לא מסווג'); link.type = 'button';
      link.addEventListener('click', () => { tab = 'review'; render(); });
      name.append(link, el('span', 'type-tag', 'לבדיקה'));
      tr.append(name, el('td', 'num', '—'), el('td', 'num strong', ilsShort(cur.byCat._unknown_out || 0)), el('td', 'num muted', ilsShort(avg('_unknown_out'))), el('td', 'num', '—'), el('td', 'bar-col'));
      rows.push(tr);
      tActual += cur.byCat._unknown_out || 0; tAvg += avg('_unknown_out');
    }
    $('#goals-body').replaceChildren(...rows);
    const foot = el('tr', 'total-row');
    foot.append(el('td', null, 'סה"כ הוצאות (בלי חיסכון)'), el('td', 'num', ilsShort(tTarget)), el('td', 'num strong', ilsShort(tActual)),
      el('td', 'num muted', ilsShort(tAvg)), el('td', 'num ' + (tActual > tTarget ? 'over' : ''), (tActual - tTarget > 0 ? '+' : '') + ilsShort(tActual - tTarget)), el('td'));
    $('#goals-foot').replaceChildren(foot);

    // הכנסות
    const incRows = [];
    for (const c of S.categories.filter(c => c.type === 'income')) {
      const a = cur.byCat[c.id] || 0, av = avg(c.id);
      if (!a && !av) continue;
      const tr = el('tr'); tr.append(el('td', null, c.name), el('td', 'num strong', ilsShort(a)), el('td', 'num muted', ilsShort(av)));
      incRows.push(tr);
    }
    if (cur.byCat._unknown_in || avg('_unknown_in')) {
      const tr = el('tr', 'unknown-row'); tr.append(el('td', null, 'לא מסווג (לבדיקה)'), el('td', 'num strong', ilsShort(cur.byCat._unknown_in || 0)), el('td', 'num muted', ilsShort(avg('_unknown_in'))));
      incRows.push(tr);
    }
    const tot = el('tr', 'total-row'); tot.append(el('td', null, 'סה"כ הכנסות'), el('td', 'num strong', ilsShort(cur.income)), el('td', 'num muted', ilsShort(allTotals.reduce((s, m) => s + m.income, 0) / months.length)));
    $('#income-body').replaceChildren(...incRows, tot);

    // חיובי אשראי מרוכזים
    const settled = all.filter(t => t.month === current && t.kind === 'card_settlement');
    const checks = settled.map(t => ({ t, match: statements.find(s => s.total === t.amount) }));
    const missing = checks.filter(c => !c.match).length;
    $('#settle-card').hidden = !settled.length;
    $('#settle-summary').textContent = missing
      ? `⚠ ${missing} חיובי אשראי בעו"ש בלי קובץ פירוט — חסר קובץ של כרטיס`
      : `✓ ${settled.length} חיובי אשראי מרוכזים בעו"ש — לכולם נקלט פירוט (לא נספרים פעמיים)`;
    $('#settle-summary').className = missing ? 'warn' : 'ok';
    $('#settle-list').replaceChildren(...checks.map(({ t, match }) => el('li', match ? 'ok' : 'warn',
      `${showDate(t.date)} · ${t.merchant} · ${ils(t.amount)} — ` + (match ? `הפירוט נקלט (${accountName(match.accountId)})` : 'חסר קובץ הפירוט של הכרטיס הזה'))));
  }

  function fillCategorySelect(select, { includeAll = false, includeNone = false } = {}) {
    const prev = select.value;
    const opts = [];
    if (includeAll) { const o = el('option', null, 'הכול'); o.value = ''; opts.push(o); }
    if (includeNone) { const o = el('option', null, 'בחרו קטגוריה…'); o.value = ''; opts.push(o); }
    const groups = [['הוצאות', c => isExpenseCat(c)], ['חיסכון והעברות', c => c.type === 'savings' || c.type === 'internal'], ['הכנסות', c => c.type === 'income']];
    for (const [label, f] of groups) {
      const g = el('optgroup'); g.label = label;
      for (const c of S.categories.filter(f)) { const o = el('option', null, c.name); o.value = c.id; g.append(o); }
      opts.push(g);
    }
    select.replaceChildren(...opts);
    if ([...select.options].some(o => o.value === prev)) select.value = prev;
  }

  function renderCategories() {
    const sel = $('#cat-select');
    if (!sel.options.length) fillCategorySelect(sel);
    const id = sel.value || 'groceries';
    sel.value = id;
    const c = cat(id);
    $('#cat-desc').textContent = c ? `${TYPE_LABEL[c.type]}${c.desc ? ' · ' + c.desc : ''}${c.target ? ' · יעד חודשי ' + ilsShort(c.target) : ''}` : '';
    const sign = c && c.type === 'income' ? -1 : 1;
    const per = months.map(m => ({ m, v: sign * all.filter(t => t.month === m && t.kind === 'regular' && catOf(t) === id).reduce((s, t) => s + signedOut(t), 0) }));
    const target = c ? c.target : 0;
    const max = Math.max(1, target, ...per.map(x => x.v));
    const chart = $('#cat-chart');
    chart.replaceChildren(...per.map(({ m, v }) => {
      const col = el('button', 'vbar' + (m === current ? ' current' : '')); col.type = 'button';
      col.title = `${monthName(m)}: ${ils(v)}${target ? ' · יעד ' + ilsShort(target) : ''}`;
      const track = el('span', 'vbar-track');
      const fill = el('span', 'vbar-fill' + (target && v > target ? ' over' : ''));
      fill.style.height = Math.max(1, Math.round(Math.max(0, v) / max * 100)) + '%';
      track.append(fill);
      if (target) { const line = el('span', 'target-line'); line.style.bottom = Math.round(target / max * 100) + '%'; track.append(line); }
      col.append(el('span', 'vbar-value', ilsShort(v)), track, el('span', 'vbar-label', shortMonth(m)));
      col.addEventListener('click', () => { current = m; render(); });
      return col;
    }));
    const tx = all.filter(t => t.month === current && t.kind === 'regular' && catOf(t) === id).sort((a, b) => b.amount - a.amount);
    $('#cat-tx-title').textContent = `${catName(id)} ב${monthName(current)} (${tx.length})`;
    const early = tx.filter(t => t.date.slice(0, 7) < current).length;
    $('#cat-tx-note').textContent = early ? `לפי חודש החיוב: ${early} מהן קניות באשראי מחודש קודם שחויבו ב${monthName(current)}.` : '';
    $('#cat-tx').replaceChildren(...tx.map(t => {
      const tr = el('tr');
      tr.append(el('td', 'date', showDate(t.date)), el('td', null, t.merchant), el('td', 'acc', accountName(t.accountId)),
        el('td', 'num ' + (t.direction === 'in' ? 'in' : ''), (t.direction === 'in' ? '+' : '') + ils(t.amount)));
      return tr;
    }));
  }

  function categoryPicker(t) {
    const s = el('select', 'cat-pick');
    fillCategorySelect(s, { includeNone: true });
    s.value = catOf(t) || '';
    s.addEventListener('change', () => { if (s.value) setCategory(t, s.value); });
    return s;
  }

  function setCategory(t, categoryId) {
    const { generic } = K.learn(t, categoryId, S);
    BudgetSettings.save(S);
    classifyAll();
    toast(generic
      ? `נשמר: "${t.merchant}" בסכום ${ils(t.amount)} ← ${catName(categoryId)}. בפעם הבאה העברה כזו תסווג לבד.`
      : `נשמר: "${t.merchant}" ← ${catName(categoryId)}. מעכשיו זה יסווג לבד.`);
    render();
    syncSoon();
  }

  function renderTransactions() {
    const accSel = $('#account-select');
    const inMonth = all.filter(t => t.month === current);
    const prevAcc = accSel.value;
    const accIds = [...new Set(inMonth.map(t => t.accountId))];
    const allOpt = el('option', null, 'כל החשבונות'); allOpt.value = '';
    accSel.replaceChildren(allOpt, ...accIds.map(id => { const o = el('option', null, accountName(id)); o.value = id; return o; }));
    if (accIds.includes(prevAcc)) accSel.value = prevAcc;
    const catSel = $('#tx-cat-filter');
    if (!catSel.options.length) fillCategorySelect(catSel, { includeAll: true });
    const acc = accSel.value, cf = catSel.value;
    const rows = inMonth.filter(t => (!acc || t.accountId === acc) && (!cf || catOf(t) === cf)).sort((a, b) => b.date.localeCompare(a.date));
    $('#tx-table tbody').replaceChildren(...rows.map(t => {
      const tr = el('tr', t.kind === 'card_settlement' ? 'muted' : '');
      const catTd = el('td');
      if (t.kind === 'card_settlement') catTd.append(el('span', 'hint', 'חיוב אשראי מרוכז · לא נספר'));
      else catTd.append(categoryPicker(t));
      tr.append(el('td', 'date', showDate(t.date)), el('td', null, t.merchant),
        el('td', 'num ' + (t.direction === 'in' ? 'in' : ''), (t.direction === 'in' ? '+' : '') + ils(t.amount)),
        catTd, el('td', 'acc', accountName(t.accountId)));
      return tr;
    }));
  }

  function renderReview() {
    const rows = all.filter(t => t.kind === 'regular' && (cls.get(t.id) || {}).review).sort((a, b) => b.date.localeCompare(a.date));
    $('#review-empty').hidden = rows.length > 0;
    $('#review-body').replaceChildren(...rows.map(t => {
      const tr = el('tr');
      const suggestion = catOf(t);
      const actions = el('td');
      if (suggestion) {
        const ok = el('button', 'secondary-btn small', 'אישור'); ok.type = 'button';
        ok.title = `לאשר: ${catName(suggestion)}`;
        ok.addEventListener('click', () => setCategory(t, suggestion));
        actions.append(ok);
      }
      const name = el('td'); name.append(el('span', null, t.merchant), el('span', 'top-meta', accountName(t.accountId)));
      tr.append(el('td', 'date', showDate(t.date)), name,
        el('td', 'num ' + (t.direction === 'in' ? 'in' : ''), (t.direction === 'in' ? '+' : '') + ils(t.amount)),
        (() => { const td = el('td'); td.append(categoryPicker(t)); return td; })(), actions);
      return tr;
    }));
  }

  let toastTimer = null;
  function toast(text) {
    const t = $('#toast'); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
  }

  // ---------- העלאת קבצים: סיכום קצר בלבד ----------
  async function handleFiles(files) {
    // קובץ הגדרות (json) שהועלה דרך כפתור ההעלאה הרגיל — נטען כהגדרות
    // קובץ הגדרות מזוהה לפי התוכן, לא רק לפי השם (בטלפון, וואטסאפ לפעמים משנה את שם הקובץ)
    const isSettings = async f => {
      if (/\.json$/i.test(f.name)) return true;
      if (f.size > 2e6 || /\.(pdf|xlsx?|csv|html?)$/i.test(f.name)) return false;
      const head = (await f.slice(0, 400).text()).trimStart();
      return head.startsWith('{') && head.includes('"household"');
    };
    const flags = await Promise.all(files.map(isSettings));
    for (const f of files.filter((_, i) => flags[i])) {
      if (await loadSettingsFile(f)) toast('✓ קובץ ההגדרות נטען');
      else toast('⚠ ' + $('#settings-msg').textContent.replace(/^⚠ /, ''));
    }
    files = files.filter((_, i) => !flags[i]);
    if (!files.length) return;
    const status = $('#import-status');
    status.hidden = false;
    status.className = 'import-status';
    status.textContent = `קורא ${files.length} קבצים…`;
    const existing = new Set(all.map(t => t.id));
    let okFiles = 0, fresh = 0, dups = 0, newest = null;
    const problems = [], newAccounts = [];
    for (const file of files) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const input = await BudgetLoaders.loadFile(file.name, bytes, env);
        const r = BudgetImporter.analyze(input, S, existing);
        if (!r.ok) { problems.push(`${file.name}: ${r.error}`); continue; }
        await BudgetStorage.addTransactions(r.fresh);
        await BudgetStorage.addStatements(r.statements);
        if (r.account.isNew && !S.accounts.some(a => a.id === r.account.id)) {
          const { isNew, ...acc } = r.account;
          S.accounts.push(acc); BudgetSettings.save(S); newAccounts.push(acc.name);
        }
        r.fresh.forEach(t => { existing.add(t.id); if (!newest || t.month > newest) newest = t.month; });
        okFiles++; fresh += r.fresh.length; dups += r.duplicates.length;
        for (const w of r.warnings) problems.push(`${file.name}: ${w}`);
      } catch (e) {
        console.error(e);
        problems.push(`${file.name}: משהו השתבש בקריאת הקובץ (${e.message})`);
      }
    }
    const parts = [`✓ ${okFiles} מתוך ${files.length} קבצים נקלטו`, `${fresh} תנועות חדשות`];
    if (dups) parts.push(`${dups} כבר היו ודילגתי עליהן`);
    if (newAccounts.length) parts.push(`נוספו ${newAccounts.length} חשבונות (אפשר לשנות שמות ב-⚙)`);
    status.replaceChildren(el('span', null, parts.join(' · ')));
    if (problems.length) {
      status.classList.add('has-problems');
      const d = el('details'); d.append(el('summary', null, `⚠ ${problems.length} הערות`));
      const ul = el('ul'); problems.forEach(p => ul.append(el('li', null, p))); d.append(ul);
      status.append(d);
    }
    const close = el('button', 'link-btn', '✕'); close.type = 'button'; close.setAttribute('aria-label', 'סגירה');
    close.addEventListener('click', () => { status.hidden = true; });
    status.append(close);
    if (newest) current = newest;
    await reload();
    if (fresh) syncSoon();
  }

  // ---------- הגדרות ----------
  function openSettings() {
    $('#set-name').value = S.household.name || '';
    $('#set-members').value = (S.household.members || []).join(', ');
    $('#set-client-id').value = (S.google && S.google.clientId) || '';
    $('#set-api-key').value = (S.google && S.google.apiKey) || '';
    $('#set-app-id').value = (S.google && S.google.appId) || '';
    $('#settings-msg').textContent = '';
    renderTargetsEdit();
    renderAccountsEdit();
    $('#settings-panel').hidden = false;
    $('#settings-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#settings-panel').scrollIntoView({ behavior: 'smooth' });
  }
  function renderTargetsEdit() {
    $('#set-targets').replaceChildren(...S.categories.filter(c => isExpenseCat(c) || c.type === 'savings').map(c => {
      const row = el('label', 'target-row');
      const inp = el('input'); inp.type = 'number'; inp.min = '0'; inp.step = '1'; inp.inputMode = 'numeric';
      inp.value = c.target ? String(c.target / 100) : ''; inp.placeholder = 'בלי יעד'; inp.dataset.id = c.id; inp.className = 'target-input';
      row.append(el('span', null, c.name), inp);
      return row;
    }));
  }
  function renderAccountsEdit() {
    const box = $('#set-accounts');
    if (!S.accounts.length) { box.replaceChildren(el('p', 'hint', 'עוד אין חשבונות. הם יופיעו כאן אחרי שתעלו קובץ.')); return; }
    const members = S.household.members || [];
    box.replaceChildren(...S.accounts.map(a => {
      const row = el('div', 'acc-row');
      const name = el('input'); name.type = 'text'; name.value = a.name; name.maxLength = 60; name.dataset.id = a.id; name.className = 'acc-name';
      const owner = el('select'); owner.dataset.id = a.id; owner.className = 'acc-owner';
      for (const v of ['', ...members, 'משותף']) { const o = el('option', null, v || 'של מי?'); o.value = v; owner.append(o); }
      owner.value = a.owner || '';
      row.append(name, owner, el('span', 'hint', a.last4 ? `מסתיים ב-${a.last4}` : ''));
      return row;
    }));
  }
  function collectSettings() {
    S.household.name = $('#set-name').value.trim() || BUDGET_DEFAULTS.household.name;
    S.household.members = $('#set-members').value.split(/[,،]/).map(x => x.trim()).filter(Boolean);
    for (const inp of document.querySelectorAll('.target-input')) {
      const c = cat(inp.dataset.id); if (c) c.target = inp.value ? Math.round(parseFloat(inp.value) * 100) : 0;
    }
    for (const inp of document.querySelectorAll('.acc-name')) {
      const a = S.accounts.find(x => x.id === inp.dataset.id); if (a && inp.value.trim()) a.name = inp.value.trim();
    }
    for (const sel of document.querySelectorAll('.acc-owner')) {
      const a = S.accounts.find(x => x.id === sel.dataset.id); if (a) a.owner = sel.value;
    }
    const inv = parseInvite($('#set-client-id').value);
    if (inv) $('#set-client-id').value = inv.c;
    if (inv && inv.k) $('#set-api-key').value = inv.k;
    const cid = $('#set-client-id').value.trim();
    const key = $('#set-api-key').value.trim(), appId = $('#set-app-id').value.trim();
    S.google = cid ? { clientId: cid, ...(key ? { apiKey: key } : {}), ...(appId ? { appId } : {}) } : undefined;
    updateDriveUi();
  }
  function applyHousehold() { $('#household-name').textContent = S.household.name; document.title = S.household.name; }

  // ---------- חיבורים ----------
  const lw = document.getElementById('load-warning'); if (lw) lw.remove();
  applyHousehold();
  $('#file-input').addEventListener('change', e => { handleFiles([...e.target.files]); e.target.value = ''; });
  const dz = $('#drop-zone');
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); document.body.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); document.body.classList.remove('dragging'); }));
  dz.addEventListener('drop', e => { if (e.dataTransfer.files.length) handleFiles([...e.dataTransfer.files]); });
  $('#prev-month').addEventListener('click', () => { const i = months.indexOf(current); if (i > 0) { current = months[i - 1]; render(); } });
  $('#next-month').addEventListener('click', () => { const i = months.indexOf(current); if (i < months.length - 1) { current = months[i + 1]; render(); } });
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  $('#cat-select').addEventListener('change', render);
  $('#account-select').addEventListener('change', render);
  $('#tx-cat-filter').addEventListener('change', render);
  $('#open-settings').addEventListener('click', () => $('#settings-panel').hidden ? openSettings() : ($('#settings-panel').hidden = true));
  $('#close-settings').addEventListener('click', () => { $('#settings-panel').hidden = true; });
  $('#save-settings').addEventListener('click', () => {
    collectSettings(); BudgetSettings.save(S); applyHousehold(); renderAccountsEdit(); classifyAll(); render();
    $('#settings-msg').textContent = '✓ נשמר במכשיר הזה';
  });
  $('#export-settings').addEventListener('click', () => {
    collectSettings(); BudgetSettings.save(S);
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'my-settings.json';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('#settings-msg').textContent = 'נשמר קובץ my-settings.json. שמרו אותו במקום פרטי (לא באתר ולא בגיטהאב).';
  });
  async function loadSettingsFile(f) {
    try {
      S = BudgetSettings.combine(BudgetSettings.fromText(await f.text()), S); // מה שנלמד במכשיר הזה נשמר
      BudgetSettings.save(S); applyHousehold(); openSettings(); classifyAll(); updateDriveUi();
      $('#cat-select').replaceChildren(); $('#tx-cat-filter').replaceChildren();
      render();
      $('#settings-msg').textContent = '✓ ההגדרות נטענו מהקובץ';
      return true;
    } catch (err) { openSettings(); $('#settings-msg').textContent = '⚠ ' + err.message; return false; }
  }
  $('#settings-file').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) await loadSettingsFile(f);
  });
  $('#clear-all').addEventListener('click', async () => {
    if (!confirm('למחוק את כל התנועות שנשמרו במכשיר הזה? ההגדרות והסיווגים שלמדתם נשארים. אי אפשר לבטל.')) return;
    await BudgetStorage.clearAll();
    $('#import-status').hidden = true;
    await reload();
  });


  // ---------- גיבוי וסנכרון מוצפן בגוגל דרייב ----------
  // הסדר: התחברות לגוגל → הורדת הקובץ המוצפן (אם יש) → פענוח בסיסמה →
  // איחוד עם מה שיש במכשיר → הצפנה מחדש → העלאה. גוגל רואה רק טקסט מוצפן.
  let vaultKey = null;          // המפתח בזיכרון (או מ-IndexedDB אם בחרו לזכור)
  let syncing = false, syncTimer = null;
  const clientId = () => S.google && S.google.clientId;
  const driveMsg = (text) => { $('#drive-msg').textContent = text; };

  function updateDriveUi() {
    const on = !!clientId();
    $('#sync-btn').hidden = !on;
    $('#drive-sync').textContent = BudgetDrive.token() ? 'סנכרון עכשיו' : 'התחברות וסנכרון';
  }

  function askPassword(isNew, message) {
    return new Promise(resolve => {
      openSettings();
      const box = $('#vault-pass');
      box.hidden = false;
      $('#vault-pass-msg').textContent = message;
      $('#vault-confirm-wrap').hidden = !isNew;
      $('#vault-password').value = ''; $('#vault-password2').value = '';
      $('#drive-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => $('#vault-password').focus(), 300);
      $('#vault-ok').onclick = () => {
        const p1 = $('#vault-password').value, p2 = $('#vault-password2').value;
        if (p1.length < 8) { $('#vault-pass-msg').textContent = 'סיסמה של 8 תווים לפחות, בבקשה.'; return; }
        if (isNew && p1 !== p2) { $('#vault-pass-msg').textContent = 'שתי הסיסמאות לא זהות.'; return; }
        box.hidden = true;
        resolve({ password: p1, remember: $('#vault-remember').checked });
      };
    });
  }

  function askFirstOrShared() {
    return new Promise(resolve => {
      openSettings();
      const box = $('#vault-choice'); box.hidden = false;
      $('#drive-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('#choice-new').onclick = () => { box.hidden = true; resolve('new'); };
      $('#choice-shared').onclick = () => { box.hidden = true; resolve('shared'); };
    });
  }

  async function rememberKey(k, remember) {
    vaultKey = k;
    if (remember) await BudgetStorage.putMeta({ id: 'vault-key', key: k.key, salt: k.salt, iter: k.iter });
    else await BudgetStorage.deleteMeta('vault-key');
  }

  async function sync({ interactive = false, join = null } = {}) {
    if (syncing) return;
    if (!clientId()) { if (interactive) { openSettings(); driveMsg('קודם צריך להדביק כאן את ה-Client ID מגוגל ולשמור.'); } return; }
    if (!BudgetDrive.token()) { if (interactive) BudgetDrive.signIn(clientId(), 'sync'); return; }
    syncing = true; $('#sync-btn').classList.add('syncing'); driveMsg('מסנכרן…');
    try {
      if (!vaultKey) { const m = await BudgetStorage.getMeta('vault-key'); if (m) vaultKey = m; }
      let file = null;
      const known = await BudgetStorage.getMeta('drive-file');
      if (known) { try { file = await BudgetDrive.getFile(known.fileId); } catch (e) { if (e.needsSignIn) throw e; } }
      if (!file) file = await BudgetDrive.findFile();
      if (!file && !vaultKey) {
        if (!interactive) return;
        if (join || (await askFirstOrShared()) === 'shared') {
          const g = { ...(S.google || {}) }; if (!g.appId) g.appId = projectNumber();
          if (!g.apiKey || !g.appId) {
            driveMsg('כדי לבחור קובץ ששותף איתכם צריך למלא למטה "API key" ו-"Project number" (בתוך "בני בית עם חשבון גוגל נפרד").');
            document.querySelector('.google-extra').open = true; return;
          }
          const id = await BudgetDrive.pickSharedFile(g, join && join.f);
          if (!id) { driveMsg('הבחירה בוטלה.'); return; }
          file = await BudgetDrive.getFile(id);
        }
      }
      const remote = file ? await BudgetDrive.download(file.id) : null;
      let data = null;
      if (remote) {
        if (!vaultKey || vaultKey.salt !== remote.salt) {
          if (!interactive) { driveMsg('צריך להקליד את הסיסמה כדי לסנכרן.'); return; }
          let msg = 'יש כבר נתונים מוצפנים בדרייב. הקלידו את הסיסמה שבחרתם.';
          for (;;) {
            const { password, remember } = await askPassword(false, msg);
            const k = await BudgetVault.keyForFile(password, remote);
            try { data = await BudgetVault.decrypt(remote, k); await rememberKey(k, remember); break; }
            catch (e) { msg = 'הסיסמה לא נכונה. נסו שוב.'; }
          }
        } else data = await BudgetVault.decrypt(remote, vaultKey);
      } else if (!vaultKey) {
        if (!interactive) return;
        const { password, remember } = await askPassword(true,
          'בחרו סיסמה לנתונים. בלעדיה אי אפשר לפתוח את הקובץ, גם לא אנחנו ולא גוגל. כדאי לשמור אותה במקום בטוח, כי אין דרך לשחזר אותה.');
        await rememberKey(await BudgetVault.newKey(password), remember);
      }
      // איחוד: תנועות לפי מזהה (אין כפילויות), הגדרות לפי מה שעודכן אחרון
      if (data) {
        await BudgetStorage.addTransactions(data.transactions || []);
        await BudgetStorage.addStatements(data.statements || []);
        if (data.settings) {
          // מכשיר שעוד לא סונכרן מקבל את ההגדרות מהדרייב. אחרת: מי ששונה אחרון קובע.
          const localChanged = S.lastSync && (S.updatedAt || '') > S.lastSync;
          const remoteNewer = !S.lastSync || !localChanged || (data.settings.updatedAt || '') > (S.updatedAt || '');
          S = remoteNewer ? BudgetSettings.combine(BudgetSettings.merge(data.settings), S) : BudgetSettings.combine(S, BudgetSettings.merge(data.settings));
          if (!S.google) S.google = { clientId: clientId() || data.settings.google?.clientId };
          BudgetSettings.save(S, { touch: false }); applyHousehold();
          $('#cat-select').replaceChildren(); $('#tx-cat-filter').replaceChildren();
        }
      }
      S.lastSync = S.updatedAt = new Date().toISOString();
      BudgetSettings.save(S, { touch: false });
      await reload();
      const payload = { transactions: all, statements, settings: S, savedAt: S.lastSync };
      const fileId = await BudgetDrive.upload(await BudgetVault.encrypt(payload, vaultKey), file && file.id);
      await BudgetStorage.putMeta({ id: 'drive-file', fileId });
      $('#drive-share').hidden = false;
      const time = new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
      driveMsg(`✓ סונכרן עם הדרייב ב-${time}. ${all.length} תנועות.`);
      $('.privacy').textContent = '🔒 מוצפן · מגובה בדרייב שלכם';
    } catch (e) {
      console.error(e);
      if (e.needsSignIn && interactive) { BudgetDrive.signIn(clientId(), 'sync'); return; }
      driveMsg('⚠ ' + e.message);
    } finally {
      syncing = false; $('#sync-btn').classList.remove('syncing'); updateDriveUi();
    }
  }

  // אחרי ייבוא או תיקון סיווג: סנכרון שקט, רק אם כבר מחוברים ויש מפתח
  function syncSoon() {
    if (!clientId() || !BudgetDrive.token()) return;
    clearTimeout(syncTimer); syncTimer = setTimeout(() => sync(), 2500);
  }

  // קישור הזמנה: נושא רק את פרטי החיבור לגוגל (לא סודיים) ואת מזהה הקובץ. בלי נתונים ובלי סיסמה.
  // מספר הפרויקט הוא תחילת ה-Client ID (הספרות שלפני המקף)
  const projectNumber = () => ((clientId() || '').match(/^(\d+)-/) || [])[1] || '';
  function inviteLink(fileId) {
    const g = S.google || {};
    const data = { c: g.clientId, k: g.apiKey, a: g.appId || projectNumber(), f: fileId };
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return location.origin + location.pathname + '#join=' + b64;
  }
  function showInvite(email, fileId) {
    const link = inviteLink(fileId);
    const box = $('#invite-box'); box.hidden = false;
    $('#invite-text').textContent = `✓ הקובץ שותף עם ${email}. עכשיו שלחו לו/ה את הקישור הזה. הסיסמה נמסרת בעל פה, לא בקישור.`;
    $('#invite-whatsapp').href = 'https://wa.me/?text=' + encodeURIComponent('הזמנה לתקציב של הבית. לפתוח בטלפון וללחוץ "התחברות": ' + link);
    $('#invite-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(link); driveMsg('✓ הקישור הועתק'); }
      catch (e) { prompt('העתיקו את הקישור:', link); }
    };
    driveMsg('');
  }
  function parseInvite(text) {
    const m = String(text || '').match(/#join=([\w-]+)/);
    if (!m) return null;
    try {
      const d = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
      if (!d.c || !/\.apps\.googleusercontent\.com$/.test(d.c)) return null;
      return d;
    } catch (e) { return null; }
  }
  function readInvite() {
    const inv = parseInvite(location.hash);
    if (location.hash.startsWith('#join=')) history.replaceState(null, '', location.pathname + location.search);
    return inv;
  }
  // הדבקת קישור הזמנה בתוך האפליקציה (למשל באפליקציה שהותקנה במסך הבית באייפון)
  function useInviteText(text) {
    const inv = parseInvite(text);
    if (!inv) return false;
    showJoin(inv);
    BudgetDrive.signIn(clientId(), 'join');
    return true;
  }
  function showJoin(inv) {
    S.google = { ...(S.google || {}), clientId: inv.c, ...(inv.k ? { apiKey: inv.k } : {}), ...(inv.a ? { appId: inv.a } : {}) };
    BudgetSettings.save(S, { touch: false }); updateDriveUi();
    sessionStorage.setItem('budget-join', JSON.stringify(inv));
    $('#welcome').hidden = true; $('#join-card').hidden = false;
  }
  window.addEventListener('hashchange', () => { const inv = readInvite(); if (inv) showJoin(inv); });
  $('#paste-invite-go').addEventListener('click', () => {
    if (!useInviteText($('#paste-invite').value)) $('#paste-invite-msg').textContent = 'זה לא נראה כמו קישור הזמנה. העתיקו את כל הקישור מההודעה בוואטסאפ.';
  });
  $('#join-go').addEventListener('click', () => BudgetDrive.signIn(clientId(), 'join'));

  $('#drive-share').addEventListener('click', () => { $('#share-box').hidden = false; $('#share-email').focus(); });
  $('#share-ok').addEventListener('click', async () => {
    const email = $('#share-email').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { driveMsg('הכתובת לא נראית תקינה.'); return; }
    const m = await BudgetStorage.getMeta('drive-file');
    if (!m) { driveMsg('קודם צריך לסנכרן פעם אחת.'); return; }
    const keyInput = $('#share-api-key');
    if (!(S.google && S.google.apiKey)) {
      if (!keyInput.value.trim()) { $('#share-key-wrap').hidden = false; keyInput.focus(); driveMsg('חסר עוד פרט אחד מגוגל: ה-API key. הדביקו אותו בשדה ולחצו שוב "שיתוף".'); return; }
      S.google = { ...S.google, apiKey: keyInput.value.trim() }; BudgetSettings.save(S);
    }
    try {
      await BudgetDrive.share(m.fileId, email);
      $('#share-box').hidden = true; $('#share-email').value = '';
      showInvite(email, m.fileId);
    } catch (e) { driveMsg('⚠ ' + e.message); }
  });
  $('#sync-btn').addEventListener('click', () => sync({ interactive: true }));
  $('#drive-sync').addEventListener('click', () => {
    const raw = $('#set-client-id').value;
    if (parseInvite(raw)) { useInviteText(raw); return; }   // הדביקו קישור הזמנה במקום Client ID
    collectSettings(); BudgetSettings.save(S); sync({ interactive: true });
  });
  $('#drive-forget').addEventListener('click', async () => {
    BudgetDrive.signOut(); vaultKey = null; await BudgetStorage.deleteMeta('vault-key'); await BudgetStorage.deleteMeta('drive-file');
    $('#drive-share').hidden = true;
    driveMsg('המכשיר נותק: הסיסמה וההתחברות נשכחו. הנתונים בדרייב לא נמחקו.'); updateDriveUi();
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

  updateDriveUi();
  (async () => {
    let after = null;
    try { after = BudgetDrive.handleRedirect(); }   // קודם כול: מוציאים את ה-token מהכתובת
    catch (e) { openSettings(); driveMsg('⚠ ' + e.message); }
    await reload();
    updateDriveUi();
    const inv = readInvite();
    if (inv) showJoin(inv);
    if (after === 'join') sync({ interactive: true, join: JSON.parse(sessionStorage.getItem('budget-join') || '{}') });
    else if (after === 'sync') sync({ interactive: true });
    else syncSoon();
  })();
})();
