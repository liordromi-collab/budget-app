// =====================================================================
//  settings-store.js — ההגדרות של הבית, שמורות במכשיר בלבד.
// =====================================================================
(function (root) {
  'use strict';
  const KEY = 'budget-settings-v1';
  const clone = o => JSON.parse(JSON.stringify(o));

  function merge(saved) {
    const d = clone(root.BUDGET_DEFAULTS);
    if (!saved) return d;
    return {
      ...d,
      ...saved,
      household: { ...d.household, ...(saved.household || {}) },
      accounts: Array.isArray(saved.accounts) ? saved.accounts : [],
      categories: Array.isArray(saved.categories) && saved.categories.length ? saved.categories : d.categories,
      categoryRules: Array.isArray(saved.categoryRules) ? saved.categoryRules : d.categoryRules,
      hintRules: Array.isArray(saved.hintRules) ? saved.hintRules : d.hintRules,
      merchantRules: Array.isArray(saved.merchantRules) ? saved.merchantRules : [],
      txOverrides: saved.txOverrides && typeof saved.txOverrides === 'object' ? saved.txOverrides : {},
      cardSettlementPatterns: Array.isArray(saved.cardSettlementPatterns) && saved.cardSettlementPatterns.length
        ? saved.cardSettlementPatterns : d.cardSettlementPatterns,
    };
  }

  function load() {
    try { return merge(JSON.parse(localStorage.getItem(KEY))); }
    catch (e) { return merge(null); }
  }
  function save(settings) { localStorage.setItem(KEY, JSON.stringify(settings)); }

  // טעינת קובץ הגדרות (למשל זה ש-Claude הכין בערכת ההתחלה)
  function fromText(text) {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !data.household) throw new Error('זה לא נראה כמו קובץ הגדרות של האפליקציה');
    for (const a of data.accounts || []) {
      if (!a.id || !a.name || !a.parser) throw new Error('בקובץ יש חשבון בלי id, name או parser');
      if (a.last4 && !/^\d{4}$/.test(a.last4)) throw new Error('last4 חייב להיות 4 ספרות בדיוק');
    }
    return merge(data);
  }

  root.BudgetSettings = { load, save, fromText, merge };
})(typeof window !== 'undefined' ? window : globalThis);
