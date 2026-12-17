// =====================================================================
//  קורא: פירוט כרטיס אשראי של בנק לאומי (קובץ "xls" שהוא בעצם דף HTML)
//  מבנה: כותרת "פרוט עסקאות לכרטיס ... XXXX לתקופה: <חודש> <שנה>"
//         ואז טבלה: תאריך העסקה | שם בית העסק | סכום העסקה | סוג העסקה | פרטים | סכום חיוב
// =====================================================================
(function (root) {
  'use strict';
  const C = root.BudgetCore;

  const parser = {
    id: 'leumi-card-html',
    label: 'כרטיס אשראי של לאומי',
    defaultAccountName: last4 => `מאסטרקארד לאומי ${last4 || ''}`.trim(),

    detect(input) {
      return input.format === 'html' && input.text.includes('פרוט עסקאות לכרטיס') && input.text.includes('לאומי');
    },

    parse(input) {
      const warnings = [];
      const title = input.rows.map(r => r.join(' ')).find(t => t.includes('פרוט עסקאות לכרטיס')) || '';
      const last4 = (title.match(/(\d{4})\s+לתקופה/) || [])[1] || null;
      const month = C.hebrewMonthToYM(title);
      if (!month) warnings.push('לא מצאתי בקובץ את חודש החיוב.');

      const transactions = [];
      let col = null;           // מיקום העמודות לפי שורת הכותרת
      let section = '';
      let total = null;

      for (const row of input.rows) {
        const joined = row.join(' ');
        if (row.includes('תאריך העסקה') && row.some(c => c.includes('סכום חיוב'))) {
          col = {
            date: row.indexOf('תאריך העסקה'),
            merchant: row.findIndex(c => c.includes('שם בית העסק')),
            amount: row.findIndex(c => c === 'סכום העסקה'),
            type: row.findIndex(c => c.includes('סוג העסקה')),
            details: row.findIndex(c => c === 'פרטים'),
            charge: row.findIndex(c => c.includes('סכום חיוב')),
          };
          continue;
        }
        if (!col) continue;
        if (row.every(c => c === row[0]) && row[0]) { section = row[0]; continue; } // שורת כותרת של קבוצה
        if (joined.includes('סה"כ')) {
          const t = C.toAgorot(row[col.charge]);
          if (t !== null) total = (total || 0) + t;
          continue;
        }
        const date = C.toISODate(row[col.date] || '');
        if (!date) continue;
        const charge = C.toAgorot(row[col.charge]);
        if (charge === null) { warnings.push(`שורה בלי סכום חיוב: ${joined}`); continue; }
        if (charge === 0) continue; // למשל דמי כרטיס שבוטלו (סכום עסקה 24, חיוב 0)

        const notes = [row[col.type], row[col.details]]
          .filter(x => x && x !== 'עסקה רגילה').join(' · ');
        transactions.push({
          date,
          month,
          merchant: C.normalizeText(row[col.merchant]),
          amount: Math.abs(charge),
          direction: charge < 0 ? 'in' : 'out',
          kind: 'regular',
          hint: '',
          notes: [section && !section.includes('בש"ח') ? section : '', notes].filter(Boolean).join(' · '),
        });
      }

      return {
        accountHint: { parser: parser.id, last4 },
        transactions,
        statements: total !== null ? [{ month, billingDate: null, total }] : [],
        warnings,
      };
    },
  };

  (root.BudgetParsers = root.BudgetParsers || []).push(parser);
})(typeof window !== 'undefined' ? window : globalThis);
