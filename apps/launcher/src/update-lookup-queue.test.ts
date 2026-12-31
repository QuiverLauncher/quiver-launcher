/**
 * Regression tests for `BatchedLookupQueue`: ensures large-library verified (`forHere`) and early ("Newest right away")
 * update lookups never self-cancel or drop sibling in-flight requests when intermediate batches flush into `setCatalog`.
 */
import { describe, expect, test } from "vitest";
import { BatchedLookupQueue } from "./update-lookup-queue";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("BatchedLookupQueue", () => {
  test("completes 20/20 staggered lookups while respecting concurrency and re-enqueues triggered by each flush", async () => {
    const resolved = new Map<string, string>();
    let inFlight = 0;
    let peakInFlight = 0;
    let flushCount = 0;
    const ids = Array.from({ length: 20 }, (_, i) => `app-${i + 1}`);

    const pool = new BatchedLookupQueue<{ id: string; waitMs: number }, string>({
      concurrency: 4,
      startDelayMs: 10,
      flushDelayMs: 15,
      run: async (task) => {
        inFlight++;
        peakInFlight = Math.max(peakInFlight, inFlight);
        try {
          await delay(task.waitMs);
          return `v2-${task.id}`;
        } finally {
          inFlight--;
        }
      },
      onFlush: (batch) => {
        flushCount++;
        for (const [id, v] of batch) resolved.set(id, v);
        // Simulate React re-running the catalog effect after every `setCatalog` flush and re-enqueuing all still-unresolved apps.
        for (const id of ids) {
          if (!resolved.has(id)) {
            const idx = Number(id.split("-")[1]);
            pool.enqueue(`${id}@v2`, id, { id, waitMs: 5 + (idx % 5) * 12 });
          }
        }
      },
    });

    for (let i = 0; i < ids.length; i++) {
      pool.enqueue(`${ids[i]}@v2`, ids[i], { id: ids[i], waitMs: 5 + ((i + 1) % 5) * 12 });
    }

    // Wait until all 20 resolve (well under 1s).
    const deadline = Date.now() + 2000;
    while (resolved.size < 20 && Date.now() < deadline) await delay(10);

    expect(resolved.size).toBe(20);
    for (const id of ids) expect(resolved.get(id)).toBe(`v2-${id}`);
    expect(peakInFlight).toBeLessThanOrEqual(4);
    expect(flushCount).toBeGreaterThanOrEqual(2);
    pool.dispose();
  });

  test("newer key for the same app supersedes a slower older lookup", async () => {
    const resolved = new Map<string, string>();
    const pool = new BatchedLookupQueue<{ tag: string; waitMs: number }, string>({
      concurrency: 4,
      flushDelayMs: 5,
      run: async ({ tag, waitMs }) => {
        await delay(waitMs);
        return tag;
      },
      onFlush: (batch) => {
        for (const [id, v] of batch) resolved.set(id, v);
      },
    });

    // Enqueue slow main-only lookup, then fast pre-release lookup for the same app.
    pool.enqueue("app-1@v2", "app-1", { tag: "stale-main", waitMs: 60 });
    pool.enqueue("app-1@v2:pre", "app-1", { tag: "fresh-pre", waitMs: 10 });

    await delay(120);
    expect(resolved.get("app-1")).toBe("fresh-pre");
    pool.dispose();
  });

  test("failed lookup releases its key so a later enqueue can retry and succeed", async () => {
    let attempts = 0;
    const resolved = new Map<string, string>();
    const pool = new BatchedLookupQueue<string, string>({
      concurrency: 2,
      flushDelayMs: 5,
      run: async (id) => {
        attempts++;
        if (attempts === 1) throw new Error("transient network error");
        return `ok-${id}`;
      },
      onFlush: (batch) => {
        for (const [id, v] of batch) resolved.set(id, v);
      },
    });

    pool.enqueue("app-1@v2", "app-1", "app-1");
    await delay(30);
    expect(resolved.size).toBe(0);

    // Retry with the exact same key now succeeds.
    expect(pool.enqueue("app-1@v2", "app-1", "app-1")).toBe(true);
    await delay(30);
    expect(resolved.get("app-1")).toBe("ok-app-1");
    pool.dispose();
  });

  test("skipped (undefined) lookup enforces retryCooldownMs before allowing a retry", async () => {
    let attempts = 0;
    const resolved = new Map<string, string>();
    const pool = new BatchedLookupQueue<string, string>({
      concurrency: 2,
      flushDelayMs: 5,
      retryCooldownMs: 60,
      run: async (id) => {
        attempts++;
        if (attempts === 1) return undefined;
        return `fresh-${id}`;
      },
      onFlush: (batch) => {
        for (const [id, v] of batch) resolved.set(id, v);
      },
    });

    expect(pool.enqueue("app-1@v2", "app-1", "app-1")).toBe(true);
    await delay(20);
    expect(resolved.size).toBe(0);
    // Immediate re-enqueue (e.g. from sibling React flush) is suppressed during cooldown.
    expect(pool.enqueue("app-1@v2", "app-1", "app-1")).toBe(false);
    // A newer version key is NOT blocked by the old key's cooldown.
    expect(pool.enqueue("app-1@v3", "app-1", "app-1")).toBe(true);
    await delay(25);
    expect(resolved.get("app-1")).toBe("fresh-app-1");

    // After the original cooldown expires, retrying that key works too.
    await delay(50);
    expect(pool.enqueue("app-1@v2", "app-1", "app-1")).toBe(true);
    await delay(25);
    expect(attempts).toBe(3);
    pool.dispose();
  });

  test("gaveUp says a lookup failed or was skipped, also past its cooldown, until it's asked again", async () => {
    const answers: (() => Promise<string | undefined>)[] = [() => Promise.reject(new Error("offline")), () => Promise.resolve(undefined), () => Promise.resolve("v2")];
    const pool = new BatchedLookupQueue<string, string>({ concurrency: 1, flushDelayMs: 5, retryCooldownMs: 20, run: () => answers.shift()!(), onFlush: () => {} });
    expect(pool.gaveUp("app-1@v2")).toBe(false);
    for (const gaveUp of [true, true, false]) {
      expect(pool.enqueue("app-1@v2", "app-1", "app-1")).toBe(true);
      expect(pool.gaveUp("app-1@v2")).toBe(false);
      await delay(40);
      expect(pool.gaveUp("app-1@v2")).toBe(gaveUp);
    }
    pool.dispose();
  });
});
