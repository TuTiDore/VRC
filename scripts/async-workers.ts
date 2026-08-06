interface WorkItem<T> {
  task: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

/** A small FIFO pool for bounding asynchronous work. */
export class AsyncWorkerPool {
  private active = 0;
  private readonly queue: WorkItem<unknown>[] = [];

  constructor(private readonly concurrency: number) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new Error("Worker pool concurrency must be a positive integer");
    }
  }

  run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ task, resolve, reject } as WorkItem<unknown>);
      this.startNext();
    });
  }

  private startNext(): void {
    while (this.active < this.concurrency) {
      const item = this.queue.shift();
      if (!item) return;

      this.active += 1;
      void Promise.resolve()
        .then(item.task)
        .then(item.resolve, item.reject)
        .finally(() => {
          this.active -= 1;
          this.startNext();
        });
    }
  }
}

/**
 * A request pool that also spaces request starts to the same hostname. Tasks for
 * other hosts can continue while one host is cooling down.
 */
export class DomainWorkerPool {
  private active = 0;
  private timer: NodeJS.Timeout | undefined;
  private readonly nextStartByDomain = new Map<string, number>();
  private readonly queue: Array<WorkItem<unknown> & { domain: string }> = [];

  constructor(
    private readonly concurrency: number,
    private readonly domainDelayMs: number,
  ) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new Error("Worker pool concurrency must be a positive integer");
    }
    if (!Number.isFinite(domainDelayMs) || domainDelayMs < 0) {
      throw new Error("Domain delay must be a non-negative number");
    }
  }

  run<T>(url: string | URL, task: () => Promise<T>): Promise<T> {
    const domain = new URL(url).hostname.toLowerCase();
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ domain, task, resolve, reject } as WorkItem<unknown> & {
        domain: string;
      });
      this.startReadyWork();
    });
  }

  private startReadyWork(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }

    let now = Date.now();
    while (this.active < this.concurrency) {
      const index = this.queue.findIndex(
        ({ domain }) => (this.nextStartByDomain.get(domain) ?? 0) <= now,
      );
      if (index === -1) break;

      const [item] = this.queue.splice(index, 1);
      this.nextStartByDomain.set(item.domain, now + this.domainDelayMs);
      this.active += 1;
      void Promise.resolve()
        .then(item.task)
        .then(item.resolve, item.reject)
        .finally(() => {
          this.active -= 1;
          this.startReadyWork();
        });
      now = Date.now();
    }

    if (this.active < this.concurrency && this.queue.length > 0) {
      const earliestStart = Math.min(
        ...this.queue.map(({ domain }) => this.nextStartByDomain.get(domain) ?? 0),
      );
      this.timer = setTimeout(() => this.startReadyWork(), Math.max(0, earliestStart - Date.now()));
    }
  }
}
