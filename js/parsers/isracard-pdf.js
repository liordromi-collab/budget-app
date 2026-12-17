// =====================================================================
//  קורא: פירוט חודשי של ישראכרט (PDF)
//  ב-PDF אין טבלה אמיתית, רק מילים עם מיקום. לכן מזהים עמודות לפי
//  המיקום האופקי (x) של הכותרות, ושורת תנועה לפי תאריך בקצה הימני.
//  שני חלקים אפשריים: "רכישות בחו"ל" ו"עסקות שחויבו / זוכו - בארץ".
//  כל חלק נגמר בשורה "סה"כ חיוב לתאריך DD/MM/YY <סכום>".
// =====================================================================
(function (root) {
  'use strict';
  const C = root.BudgetCore;
  const DATE = /^\d{2}\/\d{2}\/\d{2}$/;
  const CURRENCY = /^[₪$€£]$/;

  function numbers(items) {
    return items.filter(i => C.isAmount(i.str));
  }

  const parser = {
    id: 'isracard-pdf',
    label: 'ישראכרט (PDF)',
    defaultAccountName: last4 => `ישראכרט ${last4 || ''}`.trim(),

    detect(input) {
      return input.format === 'pdf' && /isracard|ישראכרט/i.test(input.text) && input.text.includes('פרוט פעולותיך');
    },

    parse(input) {
      const warnings = [];
      const last4 = (input.text.match(/בספרות:?\s*(\d{4})/) || [])[1] || null;
      const transactions = [];
      const statements = [];
      let section = null;      // 'abroad' | 'local'
      let chargeX = null;      // מיקום עמודת "סכום החיוב"
      let pending = [];        // תנועות שמחכות לשורת הסה"כ של החלק

      for (const line of input.lines) {
        const t = line.text;
        if (t.includes('רכישות בחו"ל')) { section = 'abroad'; chargeX = null; continue; }
        if (t.includes('עסקות שחויבו') || t.includes('עסקאות שחויבו')) { section = 'local'; chargeX = null; continue; }
        if (!section) continue;

        // שורת כותרת: מוצאים איפה נמצאת המילה "החיוב"
        const chargeHeader = line.items.find(i => i.str === 'החיוב');
        if (chargeX === null && chargeHeader && !line.items.some(i => DATE.test(i.str))) {
          chargeX = chargeHeader.x;
          continue;
        }

        // שורת סיכום של החלק
        if (t.includes('סה"כ') && t.includes('חיוב') && t.includes('לתאריך')) {
          const dateItem = line.items.find(i => DATE.test(i.str));
          if (!dateItem) continue;
          const billingDate = C.toISODate(dateItem.str);
          const nums = numbers(line.items).filter(i => i !== dateItem);
          const totalItem = nums.sort((a, b) => a.x - b.x)[0];   // הסכום הכי שמאלי בשורה
          const total = totalItem ? C.toAgorot(totalItem.str) : null;
          if (pending.length) {
            for (const tr of pending) { tr.month = billingDate.slice(0, 7); tr.billingDate = billingDate; transactions.push(tr); }
            pending = [];
            statements.push({ month: billingDate.slice(0, 7), billingDate, total });
          } else if (t.includes('בניכוי') && statements.length && statements[statements.length - 1].billingDate === billingDate) {
            statements[statements.length - 1].total = total;     // הסכום אחרי ההנחה
          }
          continue;
        }

        // שורת תנועה: מתחילה בתאריך בצד הימני
        const first = line.items[0];
        if (!first || !DATE.test(first.str) || chargeX === null || first.x < 450) continue;

        const nums = numbers(line.items);
        const chargeItem = nums
          .filter(i => Math.abs(i.x - chargeX) <= 30)
          .sort((a, b) => Math.abs(a.x - chargeX) - Math.abs(b.x - chargeX))[0];
        if (!chargeItem) { warnings.push(`לא מצאתי סכום חיוב בשורה: ${t}`); continue; }
        let charge = C.toAgorot(chargeItem.str);

        const merchant = line.items
          .filter(i => i.x > 350 && i.x < 442 && !CURRENCY.test(i.str) && !(C.isAmount(i.str) && i.x < 376))
          .map(i => i.str).join(' ');
        const hint = section === 'local'
          ? line.items.filter(i => i.x > 295 && i.x <= 350 && !C.isAmount(i.str)).map(i => i.str).join(' ')
          : '';

        // "פירוט נוסף" (משמאל לעמודת החיוב), למשל: "הוט ₪ 3.50 הנחה"
        const extra = line.items.filter(i => i.x < chargeX - 15);
        const extraText = extra.map(i => i.str).join(' ');
        let notes = extraText;
        if (extraText.includes('הנחה')) {
          const d = numbers(extra)[0];
          if (d) { charge -= C.toAgorot(d.str); notes = `${extraText} (הסכום כבר אחרי ההנחה)`; }
        }
        if (section === 'abroad') {
          const orig = line.items.filter(i => i.x > 340 && i.x < 380 && (C.isAmount(i.str) || CURRENCY.test(i.str)));
          notes = ['רכישה בחו"ל', orig.map(i => i.str).reverse().join(' ')].filter(Boolean).join(' · ');
        }

        pending.push({
          date: C.toISODate(first.str),
          month: null,
          merchant: C.normalizeText(merchant),
          amount: Math.abs(charge),
          direction: charge < 0 ? 'in' : 'out',
          kind: 'regular',
          hint,
          notes,
        });
      }

      if (pending.length) warnings.push(`${pending.length} תנועות בלי שורת סה"כ — לא נקלטו.`);
      return { accountHint: { parser: parser.id, last4 }, transactions, statements, warnings };
    },
  };

  (root.BudgetParsers = root.BudgetParsers || []).push(parser);
})(typeof window !== 'undefined' ? window : globalThis);
