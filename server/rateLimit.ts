/** Fixed-window counter per key. */
export class RateLimit {
  private hits = new Map<string, number>();
  constructor(private limit: number, windowMs: number) { setInterval(() => this.hits.clear(), windowMs).unref(); }
  allow(key: string) {
    const count = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, count);
    return count <= this.limit;
  }
}
