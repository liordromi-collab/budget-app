// =====================================================================
//  app.js — המסך: דשבורד חודשי, העלאת קבצים, ורשימת תנועות מוסתרת.
// =====================================================================
(function () {
  'use strict';
  const C = window.BudgetCore;
  let S = BudgetSettings.load();
  const env = { domParser: new DOMParser(), pdfjsLib: window.pdfjsLib };

  const $ = sel => document.querySelector(sel);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;   // textContent: בטוח, לא מריץ קוד מתוך שמות בתי עסק
    return e;
  };
  const accountName = id => (S.accounts.find(a => a.id === id) || {}).name || id;
  const showDate = iso => iso ? iso.split('-').reverse().join('/') : '';
  const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const monthName = ym => { const [y, m] = ym.split('-'); return `${MONTH_NAMES[+m - 1]} ${y}`; };
  const shortMonth = ym => { const [, m] = ym.split('-'); return `${MONTH_NAMES[+m - 1]}`; };

  let all = [];
  let statements = [];
  let months = [];
  let current = null;

  const isCounted = t => t.kind === 'regular';
  const sumOut = list => list.filter(t => isCounted(t) && t.direction === 'out').reduce((s, t) => s + t.amount, 0);
  const sumIn = list => list.filter(t => isCounted(t) && t.direction === 'in').reduce((s, t) => s + t.amount, 0);

  async function reload() {
    all = await BudgetStorage.getTransactions();
    statements = await BudgetStorage.getStatements();
    months = [...new Set(all.map(t => t.month))].sort();
    if (!months.includes(current)) current = months[months.length - 1] || null;
    render();
  }

  function render() {
    const has = all.length > 0;
    $('#welcome').hidden = has;
    $('#dashboard').hidden = !has;
    if (!has) return;

    const inMonth = all.filter(t => t.month === current);
    const idx = months.indexOf(current);
    $('#prev-month').disabled = idx <= 0;
    $('#next-month').disabled = idx >= months.length - 1;
    $('#month-label').textContent = monthName(current);
    const lastDate = inMonth.map(t => t.date).sort().pop();
    const isLatest = idx === months.length - 1;
    $('#month-coverage').textContent = isLatest && lastDate ? `נתונים עד ${showDate(lastDate)}` : '';

    // --- המספר הגדול ---
    const out = sumOut(inMonth), inn = sumIn(inMonth), left = inn - out;
    $('#hero-left').textContent = C.formatILS(left);
    $('#hero-left').className = 'hero-value ' + (left >= 0 ? 'in' : 'neg');
    $('#hero-in').textContent = C.formatILS(inn);
    $('#hero-out').textContent = C.formatILS(out);

    // --- יצא לפי חודש (עמודות) ---
    const perMonth = months.map(m => ({ m, v: sumOut(all.filter(t => t.month === m)) }));
    const maxM = Math.max(1, ...perMonth.map(x => x.v));
    $('#months-chart').replaceChildren(...perMonth.map(({ m, v }) => {
      const col = el('button', 'vbar' + (m === current ? ' current' : ''));
      col.type = 'button';
      col.title = `${monthName(m)}: ${C.formatILS(v)}`;
      const val = el('span', 'vbar-value', C.formatILS(v).replace('.00', ''));
      const track = el('span', 'vbar-track');
      const fill = el('span', 'vbar-fill');
      fill.style.height = Math.max(2, Math.round(v / maxM * 100)) + '%';
      track.append(fill);
      col.append(val, track, el('span', 'vbar-label', shortMonth(m)));
      col.addEventListener('click', () => { current = m; render(); });
      return col;
    }));

    // --- לפי חשבון (פסים אופקיים) ---
    const accIds = [...new Set(inMonth.map(t => t.accountId))];
    const perAcc = accIds.map(id => ({ id, v: sumOut(inMonth.filter(t => t.accountId === id)) }))
      .filter(x => x.v > 0).sort((a, b) => b.v - a.v);
    const maxA = Math.max(1, ...perAcc.map(x => x.v));
    $('#accounts-chart').replaceChildren(...perAcc.map(({ id, v }) => {
      const row = el('div', 'hbar');
      row.title = `${accountName(id)}: ${C.formatILS(v)}`;
      const head = el('div', 'hbar-head');
      head.append(el('span', null, accountName(id)), el('span', 'num', C.formatILS(v)));
      const track = el('div', 'hbar-track');
      const fill = el('div', 'hbar-fill');
      fill.style.width = Math.max(1, Math.round(v / maxA * 100)) + '%';
      track.append(fill);
      row.append(head, track);
      return row;
    }));

    // --- ההוצאות הגדולות ---
    const top = inMonth.filter(t => isCounted(t) && t.direction === 'out').sort((a, b) => b.amount - a.amount).slice(0, 6);
    $('#top-list').replaceChildren(...top.map(t => {
      const li = el('li');
      const text = el('div');
      text.append(el('span', 'top-name', t.merchant), el('span', 'top-meta', `${showDate(t.date)} · ${accountName(t.accountId)}`));
      li.append(text, el('span', 'num', C.formatILS(t.amount)));
      return li;
    }));

    // --- חיובי אשראי מרוכזים ---
    const settled = inMonth.filter(t => t.kind === 'card_settlement');
    const checks = settled.map(t => ({ t, match: statements.find(s => s.total === t.amount) }));
    const missing = checks.filter(c => !c.match).length;
    $('#settle-details').parentElement.hidden = settled.length === 0;
    $('#settle-summary').textContent = missing
      ? `⚠ ${missing} חיובי אשראי בעו"ש בלי קובץ פירוט — חסר קובץ של כרטיס`
      : `✓ ${settled.length} חיובי אשראי מרוכזים בעו"ש — לכולם נקלט פירוט (לא נספרים פעמיים)`;
    $('#settle-summary').className = missing ? 'warn' : 'ok';
    $('#settle-list').replaceChildren(...checks.map(({ t, match }) => {
      const li = el('li', match ? 'ok' : 'warn');
      li.textContent = `${showDate(t.date)} · ${t.merchant} · ${C.formatILS(t.amount)} — ` +
        (match ? `הפירוט נקלט (${accountName(match.accountId)})` : 'חסר קובץ הפירוט של הכרטיס הזה');
      return li;
    }));

    renderTable(inMonth);
  }

  function renderTable(inMonth) {
    const accSel = $('#account-select');
    const prev = accSel.value;
    const accIds = [...new Set(inMonth.map(t => t.accountId))];
    const allOpt = el('option', null, 'כל החשבונות'); allOpt.value = '';
    accSel.replaceChildren(allOpt, ...accIds.map(id => { const o = el('option', null, accountName(id)); o.value = id; return o; }));
    if (accIds.includes(prev)) accSel.value = prev;
    const acc = accSel.value;
    const rows = inMonth.filter(t => !acc || t.accountId === acc).sort((a, b) => b.date.localeCompare(a.date));
    $('#all-tx-summary').textContent = `כל התנועות של ${monthName(current)} (${inMonth.length})`;
    $('#tx-table tbody').replaceChildren(...rows.map(t => {
      const tr = el('tr', t.kind === 'card_settlement' ? 'muted' : '');
      const amount = (t.direction === 'in' ? '+' : '') + C.formatILS(t.amount);
      tr.append(
        el('td', 'date', showDate(t.date)),
        el('td', null, t.merchant),
        el('td', 'acc', accountName(t.accountId)),
        el('td', 'num ' + (t.direction === 'in' ? 'in' : ''), amount),
        el('td', 'notes', [t.hint, t.notes].filter(Boolean).join(' · ')),
      );
      return tr;
    }));
  }

  async function handleFiles(files) {
    const results = $('#import-results');
    results.replaceChildren();
    const box = el('div', 'card import-box');
    const head = el('div', 'import-head');
    const close = el('button', 'link-btn', 'סגירה'); close.type = 'button';
    close.addEventListener('click', () => results.replaceChildren());
    head.append(el('strong', null, 'קליטת קבצים'), close);
    box.append(head);
    results.append(box);

    const existing = new Set(all.map(t => t.id));
    let newest = null;
    for (const file of files) {
      const item = el('div', 'result');
      item.append(el('span', 'file-name', file.name), el('span', 'status', ' · קורא…'));
      box.append(item);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const input = await BudgetLoaders.loadFile(file.name, bytes, env);
        const r = BudgetImporter.analyze(input, S, existing);
        if (!r.ok) { item.classList.add('error'); item.querySelector('.status').textContent = ' · ' + r.error; continue; }
        await BudgetStorage.addTransactions(r.fresh);
        await BudgetStorage.addStatements(r.statements);
        r.fresh.forEach(t => { existing.add(t.id); if (!newest || t.month > newest) newest = t.month; });
        if (r.account.isNew && !S.accounts.some(a => a.id === r.account.id)) {
          const { isNew, ...acc } = r.account;
          S.accounts.push(acc);
          BudgetSettings.save(S);
          item.append(el('div', 'new-acc', `＋ נוסף חשבון חדש: ${acc.name}. אפשר לשנות לו שם בהגדרות (⚙).`));
        }
        const parts = [
          r.account.name,
          `${r.fresh.length} תנועות חדשות`,
          r.duplicates.length ? `${r.duplicates.length} כבר היו` : null,
        ].filter(Boolean);
        item.querySelector('.status').textContent = ' · ' + parts.join(' · ');
        item.classList.add('ok');
        for (const w of r.warnings) item.append(el('div', 'warning', '⚠ ' + w));
      } catch (e) {
        console.error(e);
        item.classList.add('error');
        item.querySelector('.status').textContent = ' · משהו השתבש בקריאת הקובץ: ' + e.message;
      }
    }
    if (newest) current = newest;
    await reload();
  }

  // --- חיבורים למסך ---
  const lw = document.getElementById('load-warning'); if (lw) lw.remove();

  // --- מסך ההגדרות ---
  function openSettings() {
    $('#set-name').value = S.household.name || '';
    $('#set-members').value = (S.household.members || []).join(', ');
    $('#settings-msg').textContent = '';
    renderAccountsEdit();
    $('#settings-panel').hidden = false;
    $('#settings-panel').scrollIntoView({ behavior: 'smooth' });
  }
  function renderAccountsEdit() {
    const box = $('#set-accounts');
    if (!S.accounts.length) { box.replaceChildren(el('p', 'hint', 'עוד אין חשבונות. הם יופיעו כאן אחרי שתעלו קובץ.')); return; }
    const members = (S.household.members || []);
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
    for (const inp of document.querySelectorAll('.acc-name')) {
      const a = S.accounts.find(x => x.id === inp.dataset.id); if (a && inp.value.trim()) a.name = inp.value.trim();
    }
    for (const sel of document.querySelectorAll('.acc-owner')) {
      const a = S.accounts.find(x => x.id === sel.dataset.id); if (a) a.owner = sel.value;
    }
  }
  function applyHousehold() {
    $('#household-name').textContent = S.household.name;
    document.title = S.household.name;
  }
  $('#open-settings').addEventListener('click', () => $('#settings-panel').hidden ? openSettings() : ($('#settings-panel').hidden = true));
  $('#close-settings').addEventListener('click', () => { $('#settings-panel').hidden = true; });
  $('#save-settings').addEventListener('click', () => {
    collectSettings(); BudgetSettings.save(S); applyHousehold(); renderAccountsEdit(); render();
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
  $('#settings-file').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      S = BudgetSettings.fromText(await f.text());
      BudgetSettings.save(S); applyHousehold(); openSettings(); render();
      $('#settings-msg').textContent = '✓ ההגדרות נטענו מהקובץ';
    } catch (err) { $('#settings-msg').textContent = '⚠ ' + err.message; }
  });
  applyHousehold();
  $('#file-input').addEventListener('change', e => { handleFiles([...e.target.files]); e.target.value = ''; });
  const dz = $('#drop-zone');
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); document.body.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); document.body.classList.remove('dragging'); }));
  dz.addEventListener('drop', e => handleFiles([...e.dataTransfer.files]));
  $('#prev-month').addEventListener('click', () => { const i = months.indexOf(current); if (i > 0) { current = months[i - 1]; render(); } });
  $('#next-month').addEventListener('click', () => { const i = months.indexOf(current); if (i < months.length - 1) { current = months[i + 1]; render(); } });
  $('#account-select').addEventListener('change', () => renderTable(all.filter(t => t.month === current)));
  $('#clear-all').addEventListener('click', async () => {
    if (!confirm('למחוק את כל התנועות שנשמרו במכשיר הזה? אי אפשר לבטל.')) return;
    await BudgetStorage.clearAll();
    $('#import-results').replaceChildren();
    await reload();
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

  reload();
})();
