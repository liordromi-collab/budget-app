// =====================================================================
//  loaders.js — פותח קובץ ומכין אותו לקריאה.
//  שום דבר לא נשלח לאינטרנט: הכול קורה כאן, בדפדפן.
//  התוצאה היא "קלט" אחיד שכל הקוראים (parsers) יודעים לעבוד איתו:
//    { name, format: 'html'|'pdf'|'xlsx'|'unknown', text, rows, lines }
//    rows  — לקובצי טבלה: מערך של שורות, כל שורה מערך של תאים (טקסט)
//    lines — לקובצי PDF: מערך של שורות, בכל שורה מילים עם מיקום אופקי (x)
// =====================================================================
(function (root) {
  'use strict';
  const { normalizeText } = root.BudgetCore;

  function sniffFormat(bytes) {
    const head = String.fromCharCode(...bytes.slice(0, 8));
    if (head.startsWith('%PDF')) return 'pdf';
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'xlsx';      // PK = קובץ zip (xlsx)
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return 'xls-binary'; // אקסל ישן אמיתי
    const start = new TextDecoder('utf-8').decode(bytes.slice(0, 2000)).toLowerCase();
    if (start.includes('<html') || start.includes('<table') || start.includes('<!doctype')) return 'html';
    return 'unknown';
  }

  // domParser: אובייקט עם parseFromString (בדפדפן: new DOMParser())
  function loadHtml(name, bytes, domParser) {
    const html = new TextDecoder('utf-8').decode(bytes);
    const doc = domParser.parseFromString(html, 'text/html');
    const rows = [];
    for (const tr of doc.querySelectorAll('tr')) {
      // רק תאים ישירים, כדי שטבלה בתוך טבלה לא תכפיל טקסט
      const cells = [...tr.children].filter(c => c.tagName === 'TD' || c.tagName === 'TH');
      if (!cells.length) continue;
      if (tr.querySelector('table')) continue;
      rows.push(cells.map(c => normalizeText(c.textContent)));
    }
    const text = rows.map(r => r.join(' ')).join('\n');
    return { name, format: 'html', rows, text, lines: [] };
  }

  async function loadPdf(name, bytes, pdfjsLib) {
    const doc = await pdfjsLib.getDocument({ data: bytes, disableFontFace: true, isEvalSupported: false }).promise;
    const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const byY = [];
      for (const it of content.items) {
        const str = normalizeText(it.str);
        if (!str) continue;
        const x = it.transform[4], y = it.transform[5];
        let line = byY.find(l => Math.abs(l.y - y) <= 2);
        if (!line) { line = { page: p, y, items: [] }; byY.push(line); }
        line.items.push({ x, str });
      }
      byY.sort((a, b) => b.y - a.y);              // מלמעלה למטה
      for (const l of byY) {
        l.items.sort((a, b) => b.x - a.x);         // מימין לשמאל
        l.text = l.items.map(i => i.str).join(' ');
        lines.push(l);
      }
    }
    const text = lines.map(l => l.text).join('\n');
    return { name, format: 'pdf', rows: [], text, lines };
  }

  async function loadFile(name, bytes, env) {
    const format = sniffFormat(bytes);
    if (format === 'html') return loadHtml(name, bytes, env.domParser);
    if (format === 'pdf') return loadPdf(name, bytes, env.pdfjsLib);
    return { name, format, rows: [], text: '', lines: [] };
  }

  root.BudgetLoaders = { loadFile, sniffFormat };
})(typeof window !== 'undefined' ? window : globalThis);
