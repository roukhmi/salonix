export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

class MemoryStorage implements KeyValueStorage {
  private memory = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.memory.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.memory.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.memory.delete(key);
  }

  clear(): void {
    this.memory.clear();
  }
}

export const memoryStorage = new MemoryStorage();

// Pluggable storage adapter; defaults to MemoryStorage in test/node environments,
// and can be replaced with SecureStore / AsyncStorage in native mobile runtime.
let activeStorage: KeyValueStorage = memoryStorage;

export function setStorageAdapter(adapter: KeyValueStorage) {
  activeStorage = adapter;
}

export function getStorageAdapter(): KeyValueStorage {
  return activeStorage;
}
