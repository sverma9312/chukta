/**
 * Chukta IndexedDB Manager for offline data caching and mutation outbox.
 */

const DB_NAME = "chukta_offline_db";
const DB_VERSION = 1;

export interface OutboxAction {
  id: string;
  type:
    | "create_group"
    | "add_member"
    | "create_expense"
    | "update_expense"
    | "delete_expense"
    | "create_settlement"
    | "delete_settlement";
  groupId: string;
  targetId?: string;
  payload?: any;
  createdAt: number;
  status: "pending" | "syncing" | "failed";
  error?: string;
}

interface CacheRecord {
  key: string;
  data: any;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(new Error("IndexedDB not available"));
  }

  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("queries")) {
        db.createObjectStore("queries", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("outbox")) {
        const outboxStore = db.createObjectStore("outbox", { keyPath: "id" });
        outboxStore.createIndex("groupId", "groupId", { unique: false });
        outboxStore.createIndex("status", "status", { unique: false });
        outboxStore.createIndex("createdAt", "createdAt", { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });

  return dbPromise;
}

export async function saveCachedQuery(key: string, data: any): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("queries", "readwrite");
    const record: CacheRecord = { key, data, updatedAt: Date.now() };
    tx.objectStore("queries").put(record);
  } catch (e) {
    console.warn("Failed to save query to IndexedDB cache", key, e);
  }
}

export async function getCachedQuery<T>(key: string): Promise<T | null> {
  try {
    const db = await getDb();
    return new Promise<T | null>((resolve) => {
      const tx = db.transaction("queries", "readonly");
      const req = tx.objectStore("queries").get(key);
      req.onsuccess = () => {
        const rec = req.result as CacheRecord | undefined;
        resolve(rec ? (rec.data as T) : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getAllCachedQueries(): Promise<Record<string, any>> {
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction("queries", "readonly");
      const req = tx.objectStore("queries").getAll();
      req.onsuccess = () => {
        const records = (req.result || []) as CacheRecord[];
        const map: Record<string, any> = {};
        for (const r of records) map[r.key] = r.data;
        resolve(map);
      };
      req.onerror = () => resolve({});
    });
  } catch {
    return {};
  }
}

export async function addOutboxAction(
  action: Omit<OutboxAction, "createdAt" | "status">,
): Promise<OutboxAction> {
  const item: OutboxAction = {
    ...action,
    createdAt: Date.now(),
    status: "pending",
  };
  try {
    const db = await getDb();
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").put(item);
  } catch (e) {
    console.warn("Failed to add action to outbox", e);
  }
  return item;
}

export async function getPendingOutboxActions(): Promise<OutboxAction[]> {
  try {
    const db = await getDb();
    return new Promise<OutboxAction[]>((resolve) => {
      const tx = db.transaction("outbox", "readonly");
      const req = tx.objectStore("outbox").getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as OutboxAction[];
        // Sort by creation time so they replay in chronological order
        items.sort((a, b) => a.createdAt - b.createdAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getGroupPendingActions(groupId: string): Promise<OutboxAction[]> {
  try {
    const all = await getPendingOutboxActions();
    return all.filter((a) => a.groupId === groupId);
  } catch {
    return [];
  }
}

export async function updateOutboxActionStatus(
  id: string,
  status: OutboxAction["status"],
  error?: string,
): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("outbox", "readwrite");
    const store = tx.objectStore("outbox");
    const req = store.get(id);
    req.onsuccess = () => {
      const item = req.result as OutboxAction | undefined;
      if (item) {
        item.status = status;
        if (error !== undefined) item.error = error;
        store.put(item);
      }
    };
  } catch (e) {
    console.warn("Failed to update outbox status", e);
  }
}

export async function removeOutboxAction(id: string): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").delete(id);
  } catch (e) {
    console.warn("Failed to remove outbox action", e);
  }
}

export async function updateOutboxGroupId(oldGroupId: string, newGroupId: string): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction("outbox", "readwrite");
    const store = tx.objectStore("outbox");
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result || []) as OutboxAction[];
      for (const item of items) {
        if (item.groupId === oldGroupId) {
          item.groupId = newGroupId;
          store.put(item);
        }
      }
    };
  } catch (e) {
    console.warn("Failed to update outbox groupId", e);
  }
}

export async function clearOfflineData(): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction(["queries", "outbox"], "readwrite");
    tx.objectStore("queries").clear();
    tx.objectStore("outbox").clear();
  } catch (e) {
    console.warn("Failed to clear offline data", e);
  }
}
