import { describe, it, expect, beforeEach } from "vitest";
import { memoryStorage, setStorageAdapter, getStorageAdapter } from "../../src/lib/storage";

describe("Mobile Storage Adapter", () => {
  beforeEach(() => {
    memoryStorage.clear();
    setStorageAdapter(memoryStorage);
  });

  it("stores and retrieves items correctly", async () => {
    const storage = getStorageAdapter();
    await storage.setItem("session_token", "jwt_token_12345");
    const retrieved = await storage.getItem("session_token");
    expect(retrieved).toBe("jwt_token_12345");
  });

  it("returns null for non-existent items", async () => {
    const storage = getStorageAdapter();
    const retrieved = await storage.getItem("missing_key");
    expect(retrieved).toBeNull();
  });

  it("removes items correctly", async () => {
    const storage = getStorageAdapter();
    await storage.setItem("user_id", "u_abc");
    await storage.removeItem("user_id");
    const retrieved = await storage.getItem("user_id");
    expect(retrieved).toBeNull();
  });
});
