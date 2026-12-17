// =====================================================================
//  importer.js — מזהה איזה קובץ זה, מפעיל את הקורא המתאים,
//  משייך לחשבון מקובץ ההגדרות ומסמן כפילויות.
// =====================================================================
(function (root) {
  'use strict';
  const C = root.BudgetCore;

  function findParser(input) {
    return (root.BudgetParsers || []).find(p => {
      try { return p.detect(input); } catch (e) { return false; }
    }) || null;
  }

  // מוצא את החשבון בהגדרות. חשבון חדש נוצר אוטומטית (isNew), והאפליקציה
  // שומרת אותו בהגדרות שבמכשיר. אפשר לשנות לו את השם במסך ההגדרות.
  function resolveAccount(hint, settings, parser) {
    const accounts = settings.accounts || [];
    const candidates = accounts.filter(a => a.parser === hint.parser);
    const match = hint.last4 ? candidates.find(a => a.last4 === hint.last4) : candidates[0];
    if (match) return { ...match, isNew: false };
    const account = {
      id: hint.parser + '-' + (hint.last4 || 'main'),
      name: parser.defaultAccountName ? parser.defaultAccountName(hint.last4) : parser.label,
      parser: hint.parser,
      owner: '',
    };
    if (hint.last4) account.last4 = hint.last4;
    return { ...account, isNew: true };
  }

  // input: הפלט של BudgetLoaders.loadFile
  // existingIds: Set של מזהי תנועות שכבר שמורות
  function analyze(input, settings, existingIds) {
    const parser = findParser(input);
    if (!parser) {
      const why = input.format === 'xlsx' || input.format === 'xls-binary'
        ? 'זה קובץ אקסל מסוג שעוד אין לו קורא. שלחו אותו ל-Claude כקובץ לדוגמה.'
        : 'לא זיהיתי מאיזה בנק או חברת אשראי הקובץ.';
      return { ok: false, fileName: input.name, error: why };
    }
    const result = parser.parse(input, settings);
    const account = resolveAccount(result.accountHint, settings, parser);
    const warnings = [...result.warnings];

    for (const t of result.transactions) { t.accountId = account.id; t.source = parser.id; }
    C.addFingerprints(result.transactions);

    const fresh = [], duplicates = [];
    const seenNow = new Set();
    for (const t of result.transactions) {
      if (existingIds.has(t.id) || seenNow.has(t.id)) duplicates.push(t);
      else { fresh.push(t); seenNow.add(t.id); }
    }
    const statements = result.statements.map(s => ({ ...s, accountId: account.id, id: `${account.id}|${s.month}|${s.billingDate || ''}` }));

    return { ok: true, fileName: input.name, parser: parser.label, account, fresh, duplicates, statements, warnings };
  }

  root.BudgetImporter = { analyze, findParser };
})(typeof window !== 'undefined' ? window : globalThis);
