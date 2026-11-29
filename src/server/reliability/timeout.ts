/** Timeout + circuit breaker for external calls (docs/14 §3). */
export async function withTimeout<T>(p: Promise<T>, ms: number, label = 'op'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<T>((_, rej) => {
        timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class CircuitOpenError extends Error {
  constructor(name: string) {
    super(`circuit ${name} is open`);
  }
}

/** Opens after `threshold` failures within `windowMs`; half-open after `coolDownMs`. */
export class CircuitBreaker {
  private failures: number[] = [];
  private openedAt: number | null = null;
  constructor(
    readonly name: string,
    private threshold = 5,
    private windowMs = 60_000,
    private coolDownMs = 30_000,
    private now: () => number = Date.now,
  ) {}

  get state(): 'closed' | 'open' | 'half-open' {
    if (this.openedAt == null) return 'closed';
    return this.now() - this.openedAt >= this.coolDownMs ? 'half-open' : 'open';
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') throw new CircuitOpenError(this.name);
    try {
      const r = await fn();
      this.failures = [];
      this.openedAt = null;
      return r;
    } catch (e) {
      const t = this.now();
      this.failures = [...this.failures.filter((x) => t - x < this.windowMs), t];
      if (this.state === 'half-open' || this.failures.length >= this.threshold) this.openedAt = t;
      throw e;
    }
  }
}
