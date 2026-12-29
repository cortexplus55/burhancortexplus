// Tek cihazdaki sekmeler aynı kullanıcı için okuma ve yazmayı bir işlemde yapar.
// İstek başarısı yeterli değil. Mağaza ancak sıkı yazım onayından sonra açılabilir.
const table = "attempts";
export function journalTransaction<T>(user: string, change: (stored: unknown) => {
  value: T;
  write?: unknown;
}): Promise<T> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error("Sipariş kaydı doğrulanamadı."));
    const open = indexedDB.open("cp.store.attempts", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(table);
    open.onerror = fail;
    let blocked = false;
    open.onblocked = () => { blocked = true; fail(); };
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction(table, "readwrite", { durability: "strict" });
        if (tx.durability !== "strict") { tx.abort(); fail(); return; }
        const store = tx.objectStore(table);
        const read = store.get(user);
        tx.onabort = fail;
        read.onsuccess = () => {
          try {
            const result = change(read.result);
            if (result.write !== undefined) store.put(result.write, user);
            tx.oncomplete = () => resolve(result.value);
          } catch { tx.abort(); }
        };
      } catch { fail(); }
      finally { db.close(); }
    };
  });
}
