/**
 * Persistent concurrency-capped, batched async lookup queue for catalog update checks (`forHere` and `early` in
 * `store.tsx`). Lives across React re-renders so flushing one batch into `setCatalog` never cancels or drops
 * sibling in-flight requests or buffered results; only `dispose()` (on unmount or client change) stops it.
 */
export type BatchedLookupOptions<Task, Result> = {
  /** Maximum concurrent in-flight lookups. */
  concurrency: number;
  /** Optional initial delay before starting the first batch after mount so startup doesn't contend with first paint. */
  startDelayMs?: number;
  /** Debounce window to coalesce completed results into a single batched `onFlush` call. */
  flushDelayMs: number;
  /** Executes a single lookup; returning `undefined` skips writing a result for this task. */
  run: (task: Task) => Promise<Result | undefined>;
  /** Applies a batch of completed results (id → result). */
  onFlush: (batch: Map<string, Result>) => void;
};

type Queued<Task> = { key: string; id: string; task: Task };

export class BatchedLookupQueue<Task, Result> {
  private readonly concurrency: number;
  private readonly startDelayMs: number;
  private readonly flushDelayMs: number;
  private runFn: (task: Task) => Promise<Result | undefined>;
  private onFlushFn: (batch: Map<string, Result>) => void;

  private readonly queue: Queued<Task>[] = [];
  private readonly active = new Set<string>();
  private readonly latestKeyById = new Map<string, string>();
  private readonly pending = new Map<string, Result>();
  private running = 0;
  private started = false;
  private disposed = false;
  private startTimer: ReturnType<typeof setTimeout> | undefined;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: BatchedLookupOptions<Task, Result>) {
    this.concurrency = Math.max(1, options.concurrency);
    this.startDelayMs = options.startDelayMs ?? 0;
    this.flushDelayMs = options.flushDelayMs;
    this.runFn = options.run;
    this.onFlushFn = options.onFlush;
  }

  /** Keeps callbacks current with the latest React render without cancelling in-flight workers. */
  updateHandlers(run: (task: Task) => Promise<Result | undefined>, onFlush: (batch: Map<string, Result>) => void) {
    this.runFn = run;
    this.onFlushFn = onFlush;
  }

  /** Queues a lookup if its key isn't already queued or in flight. */
  enqueue(key: string, id: string, task: Task): boolean {
    if (this.disposed || this.active.has(key)) return false;
    this.active.add(key);
    this.latestKeyById.set(id, key);
    this.queue.push({ key, id, task });
    this.scheduleStart();
    return true;
  }

  private scheduleStart() {
    if (this.disposed) return;
    if (!this.started && this.startDelayMs > 0) {
      if (this.startTimer !== undefined) return;
      this.startTimer = setTimeout(() => {
        this.startTimer = undefined;
        this.started = true;
        this.pump();
      }, this.startDelayMs);
      return;
    }
    this.started = true;
    this.pump();
  }

  private pump() {
    while (!this.disposed && this.running < this.concurrency && this.queue.length > 0) {
      this.running++;
      void this.worker();
    }
  }

  private async worker() {
    try {
      while (!this.disposed && this.queue.length > 0) {
        const next = this.queue.shift()!;
        try {
          const result = await this.runFn(next.task);
          if (!this.disposed && result !== undefined && this.latestKeyById.get(next.id) === next.key) {
            this.pending.set(next.id, result);
            this.scheduleFlush();
          }
        } catch {
          // Transient offline/API error: key is released in `finally` so a future render or refresh can retry.
        } finally {
          this.active.delete(next.key);
        }
      }
    } finally {
      this.running--;
      if (!this.disposed && this.running === 0 && this.queue.length === 0 && this.pending.size > 0) {
        this.flush();
      }
    }
  }

  private scheduleFlush() {
    if (this.disposed || this.flushTimer !== undefined) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      this.flush();
    }, this.flushDelayMs);
  }

  private flush() {
    if (this.flushTimer !== undefined) {
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
    }
    if (this.disposed || this.pending.size === 0) return;
    const batch = new Map(this.pending);
    this.pending.clear();
    this.onFlushFn(batch);
  }

  /** Stops all timers and prevents further flushes (call only on unmount or client swap). */
  dispose() {
    this.disposed = true;
    if (this.startTimer !== undefined) {
      clearTimeout(this.startTimer);
      this.startTimer = undefined;
    }
    if (this.flushTimer !== undefined) {
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
    }
    this.queue.length = 0;
    this.active.clear();
    this.latestKeyById.clear();
    this.pending.clear();
  }
}
