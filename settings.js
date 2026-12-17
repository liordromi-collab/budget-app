// =====================================================================
//  ברירות מחדל בלבד. אין כאן שום פרט אישי.
//  ההגדרות של הבית (שמות, חשבונות, כרטיסים) נשמרות במכשיר בלבד,
//  דרך מסך "הגדרות" באפליקציה, ולא בקוד. כך אפשר לפרסם את הקוד בלי
//  לחשוף אף פרט.
//  בערכת ההתחלה: Claude יוצר קובץ הגדרות (my-settings.json) לפי שאלות
//  הפתיחה, והמשתמש טוען אותו במסך ההגדרות.
// =====================================================================
window.BUDGET_DEFAULTS = {
  version: 1,
  household: {
    name: 'התקציב של הבית',
    members: [],
    // 'shared'  = כולם רואים את כל התנועות (חשבון משותף)
    // 'private' = לכל אחד כספת משלו, ולבית עובר רק סיכום
    privacyMode: 'shared',
  },
  // החשבונות והכרטיסים. נוספים לבד בפעם הראשונה שמעלים קובץ שלהם.
  // last4 = 4 הספרות האחרונות של כרטיס, רק כדי להבחין בין כרטיסים.
  accounts: [],
  // שורות בעו"ש שהן החיוב המרוכז של כרטיס אשראי (לא נספרות כהוצאה).
  // שימו לב: "ישראכרט בע"מ" לבד הוא דמי כרטיס, וזו הוצאה רגילה.
  // קטגוריות. type: fixed=קבועה, bimonthly=דו-חודשית, variable=משתנה הכרחית,
  // discretionary=רשות, annual=שנתית, savings=חיסכון, internal=העברה פנימית (לא נספרת),
  // income=הכנסה. target = יעד חודשי באגורות (0 = בלי יעד).
  categories: [
    { id: 'housing', name: 'דיור', type: 'fixed', target: 0, desc: 'משכנתא או שכירות, ועד בית' },
    { id: 'arnona-water', name: 'ארנונה ומים', type: 'bimonthly', target: 0, desc: 'ארנונה, תאגיד מים' },
    { id: 'electricity-gas', name: 'חשמל וגז', type: 'bimonthly', target: 0, desc: 'חברת חשמל, גז' },
    { id: 'communication', name: 'תקשורת', type: 'fixed', target: 0, desc: 'סלולר, אינטרנט, טלוויזיה' },
    { id: 'insurance', name: 'ביטוחים', type: 'fixed', target: 0, desc: 'בריאות, חיים, דירה, רכב' },
    { id: 'groceries', name: 'סופר ומזון', type: 'variable', target: 0, desc: 'סופרמרקט, ירקן, מאפייה' },
    { id: 'car', name: 'רכב ותחבורה', type: 'variable', target: 0, desc: 'דלק, חניה, טיפולים, תחבורה ציבורית' },
    { id: 'health', name: 'בריאות ופארם', type: 'variable', target: 0, desc: 'רופאים, תרופות, פארם, טיפולים' },
    { id: 'kids', name: 'ילדים וחינוך', type: 'variable', target: 0, desc: 'חוגים, צהרונים, ציוד, קורסים' },
    { id: 'dining', name: 'מסעדות ובילויים', type: 'discretionary', target: 0, desc: 'מסעדות, בתי קפה, משלוחים' },
    { id: 'shopping', name: 'קניות וביגוד', type: 'discretionary', target: 0, desc: 'ביגוד, כלי בית, קניות אונליין' },
    { id: 'subscriptions', name: 'מנויים', type: 'fixed', target: 0, desc: 'סטרימינג, אפליקציות, חדר כושר' },
    { id: 'gifts', name: 'מתנות ואירועים', type: 'annual', target: 0, desc: 'מתנות, ימי הולדת, חגים' },
    { id: 'vacations', name: 'חופשות', type: 'annual', target: 0, desc: 'טיסות, מלונות, צימרים' },
    { id: 'loans', name: 'החזר הלוואות', type: 'fixed', target: 0, desc: 'פירעון הלוואות' },
    { id: 'misc', name: 'שונות', type: 'discretionary', target: 0, desc: 'כל מה שלא מתאים לקטגוריה אחרת' },
    { id: 'savings', name: 'חיסכון', type: 'savings', target: 0, desc: 'הפקדה לחיסכון, השקעות, פיקדון' },
    { id: 'internal', name: 'העברה פנימית', type: 'internal', target: 0, desc: 'כסף שעבר בין החשבונות שלכם. לא נספר' },
    { id: 'salary', name: 'משכורת', type: 'income', target: 0, desc: '' },
    { id: 'other-income', name: 'הכנסה אחרת', type: 'income', target: 0, desc: '' },
  ],
  // כללי סיווג כלליים (בתי עסק מוכרים בישראל). הכללים האישיים של כל בית
  // והתיקונים שלו נשמרים בהגדרות שבמכשיר.
  // match = טקסט שמופיע בשם בית העסק. amount (אגורות) / direction ('in'/'out') — אופציונלי.
  // review = true: לסווג, אבל להציג גם ב"לבדיקה".
  categoryRules: [
    { match: 'שופרסל', category: 'groceries' }, { match: 'רמי לוי', category: 'groceries' },
    { match: 'יוחננוף', category: 'groceries' }, { match: 'ויקטורי', category: 'groceries' },
    { match: 'אושר עד', category: 'groceries' }, { match: 'טיב טעם', category: 'groceries' },
    { match: 'מגה בעיר', category: 'groceries' }, { match: 'יינות ביתן', category: 'groceries' },
    { match: 'סופר פארם', category: 'health' }, { match: 'בי קיור', category: 'health' },
    { match: 'חברת החשמל', category: 'electricity-gas' }, { match: 'אמישראגז', category: 'electricity-gas' }, { match: 'סופרגז', category: 'electricity-gas' },
    { match: 'סלקום', category: 'communication' }, { match: 'פרטנר', category: 'communication' }, { match: 'בזק', category: 'communication' },
    { match: 'פלאפון', category: 'communication' }, { match: 'הוט מובייל', category: 'communication' },
    { match: 'spotify', category: 'subscriptions' }, { match: 'netflix', category: 'subscriptions' }, { match: 'apple.com', category: 'subscriptions' },
    { match: 'wolt', category: 'dining' }, { match: 'תן ביס', category: 'dining' },
    { match: 'סונול', category: 'car' }, { match: 'דור אלון', category: 'car' }, { match: 'דלק', category: 'car' }, { match: 'פז ', category: 'car' },
    { match: 'חניון', category: 'car' }, { match: 'רב-פס', category: 'car' }, { match: 'cello', category: 'car' }, { match: 'פנגו', category: 'car' },
    { match: 'aliexpress', category: 'shopping' }, { match: 'amazon', category: 'shopping' },
    { match: 'פרעון הלוואה', category: 'loans' },
    { match: 'ביטוח', category: 'insurance' }, { match: 'מגדל חיים', category: 'insurance' }, { match: 'הפניקס', category: 'insurance' },
    { match: 'מנורה מבטחים', category: 'insurance' }, { match: 'כלל ביטוח', category: 'insurance' }, { match: 'מכבי', category: 'insurance' },
    { match: 'קניית ניירות ערך', category: 'savings' },
    { match: 'מענק בנק', category: 'other-income', direction: 'in' },
    { match: 'bit', category: 'misc', review: true }, { match: 'paybox', category: 'misc', review: true },
    { match: 'משיכת מזומן', category: 'misc', review: true },
  ],
  // ענף העסק שמופיע בפירוט של ישראכרט ← קטגוריה (כשאין כלל אחר)
  hintRules: [
    { match: 'מכולת/סופר', category: 'groceries' }, { match: 'מעדניות', category: 'groceries' },
    { match: 'מסעדות/קפה', category: 'dining' }, { match: 'דלק', category: 'car' },
    { match: 'קניה אינט', category: 'shopping' }, { match: 'פארמה', category: 'health' },
  ],
  // תיקונים שהמשתמש עשה. נוצרים מהמסך, לא כותבים ידנית.
  merchantRules: [],
  txOverrides: {},

  cardSettlementPatterns: [
    'ישראכרט-כ', 'מאסטרקארד', 'כ.א.ל', 'כאל', 'מקס איט', 'לאומי קארד', 'אמריקן אקספרס', 'דיינרס',
  ],
};
