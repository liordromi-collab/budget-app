// =====================================================================
//  core.js — כלים משותפים: סכומים, תאריכים, טביעת אצבע לתנועה
// =====================================================================
(function (root) {
  'use strict';

  // "1,234.56 ₪" / "-12.30" / "12.30-"  ->  123456 (אגורות, מספר שלם)
  function toAgorot(text) {
    if (text === null || text === undefined) return null;
    let s = String(text).replace(/[₪\s,\u200e\u200f\u202a-\u202e]/g, '');
    if (!s) return null;
    let negative = false;
    if (s.startsWith('-')) { negative = true; s = s.slice(1); }
    if (s.endsWith('-')) { negative = true; s = s.slice(0, -1); }
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    const [whole, frac = ''] = s.split('.');
    const value = parseInt(whole, 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
    return negative ? -value : value;
  }

  function isAmount(text) { return toAgorot(text) !== null && /\d\.\d\d-?$/.test(String(text).trim()); }

  // 123456 -> "1,234.56 ₪"
  function formatILS(agorot) {
    const sign = agorot < 0 ? '-' : '';
    const abs = Math.abs(agorot);
    const whole = Math.floor(abs / 100).toLocaleString('en-US');
    const frac = String(abs % 100).padStart(2, '0');
    return `${sign}${whole}.${frac} ₪`;
  }

  // "08/12/26" או "08.12.2026" -> "2026-12-08"
  function toISODate(text) {
    const m = String(text).trim().match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
    if (!m) return null;
    let [, d, mo, y] = m;
    if (y.length === 2) y = '20' + y;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const HEBREW_MONTHS = {
    'ינואר': '01', 'פברואר': '02', 'מרץ': '03', 'מרס': '03', 'אפריל': '04', 'מאי': '05', 'יוני': '06',
    'יולי': '07', 'אוגוסט': '08', 'ספטמבר': '09', 'אוקטובר': '10', 'נובמבר': '11', 'דצמבר': '12',
  };
  // "דצמבר 2026" -> "2026-12"
  function hebrewMonthToYM(text) {
    const m = String(text).match(/(ינואר|פברואר|מרץ|מרס|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)\s+(\d{4})/);
    return m ? `${m[2]}-${HEBREW_MONTHS[m[1]]}` : null;
  }

  function normalizeText(s) {
    return String(s || '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
  }

  // טביעת אצבע: חשבון + תאריך + כיוון + סכום + בית עסק + מספר המופע באותו קובץ.
  // כך שתי קניות זהות באותו יום (למשל שני קפה) לא נחשבות כפילות,
  // אבל אותו קובץ שמועלה פעמיים — כן.
  function addFingerprints(transactions) {
    const seen = {};
    for (const t of transactions) {
      const base = [t.accountId, t.date, t.direction, t.amount, normalizeText(t.merchant)].join('|');
      seen[base] = (seen[base] || 0) + 1;
      t.id = base + '|#' + seen[base];
    }
    return transactions;
  }

  root.BudgetCore = { toAgorot, isAmount, formatILS, toISODate, hebrewMonthToYM, normalizeText, addFingerprints };
})(typeof window !== 'undefined' ? window : globalThis);
