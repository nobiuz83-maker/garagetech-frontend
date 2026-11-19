export interface ReceiptFile { id: string; billId: string; name: string; type: string; blob: Blob }
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const types = ['application/pdf', 'image/jpeg', 'image/png'];
export function validateReceipt(file: Blob) { if (!types.includes(file.type) || file.size === 0 || file.size > MAX_RECEIPT_BYTES) throw new Error('attachment'); }
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('garagetech.accounting.receipts', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('receipts', { keyPath: 'id' }).createIndex('billId', 'billId'); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); request.onblocked = () => reject(new Error('attachment'));
  });
}
async function operation<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('receipts', mode), request = action(tx.objectStore('receipts'));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error ?? new Error('attachment')); };
  });
}
export async function listReceipts(billId: string): Promise<ReceiptFile[]> { return operation('readonly', store => store.index('billId').getAll(billId)); }
export async function saveReceipt(billId: string, file: File, replaceId?: string) {
  validateReceipt(file);
  if (replaceId && !(await listReceipts(billId)).some(r => r.id === replaceId)) throw new Error('attachment');
  const receipt: ReceiptFile = { id: replaceId ?? crypto.randomUUID(), billId, name: file.name, type: file.type, blob: file };
  await operation('readwrite', store => store.put(receipt)); return receipt;
}
export async function removeReceipt(id: string) { await operation('readwrite', store => store.delete(id)); }
