// =====================================================================
//  storage.js — שמירה בתוך הדפדפן (IndexedDB), במכשיר הזה בלבד.
//  העותק בדרייב מוצפן בסיסמה (ראו vault.js ו-drive.js).
// =====================================================================
(function (root) {
  'use strict';
  const DB_NAME = 'budget-app';
  const DB_VERSION = 2;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('transactions')) db.createObjectStore('transactions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('statements')) db.createObjectStore('statements', { keyPath: 'id' });
        // מפתח ההצפנה (אם בחרו לזכור במכשיר) ומזהה הקובץ בדרייב. המפתח לא ניתן לייצוא.
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      const result = fn(s);
      t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
      t.onerror = () => reject(t.error);
    });
  }

  const getAll = store => tx(store, 'readonly', s => s.getAll());
  const putMany = (store, items) => tx(store, 'readwrite', s => { for (const i of items) s.put(i); });
  const clear = store => tx(store, 'readwrite', s => s.clear());

  root.BudgetStorage = {
    getTransactions: () => getAll('transactions'),
    getStatements: () => getAll('statements'),
    addTransactions: items => putMany('transactions', items),
    addStatements: items => putMany('statements', items),
    clearAll: async () => { await clear('transactions'); await clear('statements'); },
    getMeta: async id => (await getAll('meta')).find(m => m.id === id) || null,
    putMeta: item => putMany('meta', [item]),
    deleteMeta: id => tx('meta', 'readwrite', s => s.delete(id)),
  };
})(window);
