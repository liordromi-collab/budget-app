// =====================================================================
//  קורא: דף חשבון עו"ש של בנק לאומי (PDF, "ייצוא דפי חשבון")
//  עמודות: תאריך | סוג תנועה | זכות | חובה | יתרה מצטברת
//  זכות = כסף שנכנס, חובה = כסף שיצא. מזהים לפי המיקום של הכותרות.
//  את מספר החשבון שבראש הדף הקורא לא קורא ולא שומר.
// =====================================================================
(function (root) {
  'use strict';
  const C = root.BudgetCore;
  const DATE = /^\d{2}\.\d{2}\.\d{4}$/;

  const parser = {
    id: 'leumi-bank-pdf',
    label: 'דף חשבון עו"ש לאומי (PDF)',
    defaultAccountName: () => 'עו"ש לאומי',

    detect(input) {
      const t = input.text;
      return input.format === 'pdf' && t.includes('דף חשבון') && t.includes('סוג תנועה') && t.includes('זכות') && t.includes('חובה');
    },

    parse(input, settings) {
      const warnings = [];
      const transactions = [];
      let creditX = null, debitX = null;
      const patterns = (settings && settings.cardSettlementPatterns) || [];

      for (const line of input.lines) {
        const credit = line.items.find(i => i.str === 'זכות');
        const debit = line.items.find(i => i.str === 'חובה');
        if (credit && debit) { creditX = credit.x; debitX = debit.x; continue; }
        if (creditX === null) continue;

        const first = line.items[0];
        if (!first || !DATE.test(first.str)) continue;

        const amounts = line.items.filter(i => C.isAmount(i.str));
        const inItem = amounts.find(i => Math.abs(i.x - creditX) <= 45);
        const outItem = amounts.find(i => Math.abs(i.x - debitX) <= 45);
        if (!inItem && !outItem) { warnings.push(`לא מצאתי סכום בשורה: ${line.text}`); continue; }
        const item = inItem || outItem;
        const description = line.items
          .filter(i => i.x > creditX + 40 && i !== first)
          .map(i => i.str).join(' ');
        const date = C.toISODate(first.str);
        const isSettlement = !!outItem && patterns.some(p => description.includes(p));

        transactions.push({
          date,
          month: date.slice(0, 7),
          merchant: C.normalizeText(description),
          amount: Math.abs(C.toAgorot(item.str)),
          direction: inItem ? 'in' : 'out',
          kind: isSettlement ? 'card_settlement' : 'regular',
          hint: '',
          notes: isSettlement ? 'חיוב מרוכז של כרטיס אשראי — לא נספר, הפירוט מגיע מקובץ הכרטיס' : '',
        });
      }
      if (creditX === null) warnings.push('לא מצאתי את כותרות הטבלה (זכות / חובה).');
      return { accountHint: { parser: parser.id, last4: null }, transactions, statements: [], warnings };
    },
  };

  (root.BudgetParsers = root.BudgetParsers || []).push(parser);
})(typeof window !== 'undefined' ? window : globalThis);
