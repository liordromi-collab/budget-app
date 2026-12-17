// =====================================================================
//  vault.js — הצפנה של קובץ הנתונים בסיסמה (בתוך הדפדפן בלבד).
//  AES-GCM 256, המפתח נגזר מהסיסמה ב-PBKDF2-SHA256 (600,000 סבבים).
//  הסיסמה עצמה לא נשמרת בשום מקום. אפשר לזכור במכשיר את המפתח
//  כאובייקט שאי אפשר לייצא (non-extractable), בתוך IndexedDB.
// =====================================================================
(function (root) {
  'use strict';
  const ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const subtle = () => (root.crypto && root.crypto.subtle) || globalThis.crypto.subtle;
  const rand = n => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));

  async function deriveKey(password, salt, iter = ITER) {
    const base = await subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  // יצירת מפתח חדש (מלח חדש) — בפעם הראשונה שבוחרים סיסמה
  async function newKey(password) {
    const salt = rand(16);
    return { key: await deriveKey(password, salt), salt: b64(salt), iter: ITER };
  }
  // מפתח לקובץ קיים — לפי המלח שכתוב בקובץ
  async function keyForFile(password, file) {
    return { key: await deriveKey(password, unb64(file.salt), file.iter), salt: file.salt, iter: file.iter };
  }

  async function encrypt(obj, k) {
    const iv = rand(12);
    const data = await subtle().encrypt({ name: 'AES-GCM', iv }, k.key, enc.encode(JSON.stringify(obj)));
    return { app: 'budget-app-vault', v: 1, kdf: 'PBKDF2-SHA256', iter: k.iter, salt: k.salt, iv: b64(iv), data: b64(data) };
  }

  async function decrypt(file, k) {
    if (!file || file.app !== 'budget-app-vault') throw new Error('זה לא קובץ נתונים של האפליקציה');
    if (k.salt !== file.salt) throw new Error('המפתח לא מתאים לקובץ');
    try {
      const plain = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(file.iv) }, k.key, unb64(file.data));
      return JSON.parse(dec.decode(plain));
    } catch (e) { throw new Error('הסיסמה לא נכונה'); }
  }

  root.BudgetVault = { newKey, keyForFile, encrypt, decrypt };
})(typeof window !== 'undefined' ? window : globalThis);
