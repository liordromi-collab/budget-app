// =====================================================================
//  classify.js — שיוך כל תנועה לקטגוריה.
//  סדר העדיפויות:
//   1. תיקון ידני לתנועה הזו בדיוק (txOverrides)
//   2. כלל שנלמד מתיקון של המשתמש (merchantRules)
//   3. כללי הבית וכללים כלליים (categoryRules)
//   4. ענף העסק מהפירוט של ישראכרט (hintRules)
//  תנועה בלי קטגוריה, או עם כלל שמסומן review, מופיעה ב"לבדיקה".
// =====================================================================
(function (root) {
  'use strict';
  const norm = s => String(s || '').toLowerCase().replace(/[\u200e\u200f"'`׳״]/g, '').replace(/\s+/g, ' ').trim();

  // תיאורים כלליים מהבנק, שאי אפשר ללמוד מהם לפי השם בלבד.
  // תיקון של תנועה כזו נזכר לפי השם + הסכום.
  const GENERIC = ['העברה', 'bit', 'paybox', 'הוראת קבע', 'משיכת מזומן', 'הפקדה', 'זיכוי'];
  const isGeneric = merchant => GENERIC.some(g => norm(merchant).includes(g));

  function ruleMatches(rule, t, text) {
    if (rule.exact ? norm(t.merchant) !== norm(rule.match) : !text.includes(norm(rule.match))) return false;
    if (rule.amount != null && rule.amount !== t.amount) return false;
    if (rule.direction && rule.direction !== t.direction) return false;
    return true;
  }

  function classify(t, settings) {
    if (t.kind === 'card_settlement') return { category: null, source: 'settlement', review: false };
    const cats = new Set(settings.categories.map(c => c.id));
    const ok = id => cats.has(id);

    const manual = settings.txOverrides[t.id];
    if (manual && ok(manual)) return { category: manual, source: 'manual', review: false };

    const text = norm(t.merchant);
    // כללים ספציפיים יותר (עם סכום) קודם
    const bySpecificity = list => [...list].sort((a, b) => (b.amount != null) - (a.amount != null));
    for (const r of bySpecificity(settings.merchantRules)) {
      if (ruleMatches(r, t, text) && ok(r.category)) return { category: r.category, source: 'learned', review: false };
    }
    for (const r of bySpecificity(settings.categoryRules)) {
      if (ruleMatches(r, t, text) && ok(r.category)) return { category: r.category, source: 'rule', review: !!r.review };
    }
    if (t.hint) {
      const h = norm(t.hint);
      const r = settings.hintRules.find(r => h.includes(norm(r.match)));
      if (r && ok(r.category)) return { category: r.category, source: 'hint', review: false };
    }
    return { category: null, source: null, review: true };
  }

  // המשתמש בחר קטגוריה לתנועה: שומרים לתנועה הזו, ולומדים לפעם הבאה.
  // מחזיר תיאור של מה שנלמד (להודעה במסך).
  function learn(t, categoryId, settings) {
    settings.txOverrides[t.id] = categoryId;
    const generic = isGeneric(t.merchant);
    const rule = { match: t.merchant, category: categoryId, exact: true };
    if (generic) { rule.amount = t.amount; rule.direction = t.direction; }
    settings.merchantRules = settings.merchantRules.filter(r =>
      !(r.exact && norm(r.match) === norm(rule.match) && (r.amount ?? null) === (rule.amount ?? null)));
    settings.merchantRules.push(rule);
    return { generic };
  }

  root.BudgetClassify = { classify, learn, isGeneric, norm };
})(typeof window !== 'undefined' ? window : globalThis);
