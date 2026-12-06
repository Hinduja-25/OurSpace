// Per-socket rate limiting: allows bursts up to `capacity`, refilling at
// `refillPerSecond`. Each socket has its own buckets, so no shared state.
export class TokenBucket {
  constructor({ capacity, refillPerSecond, now = () => Date.now() }) {
    this.capacity = capacity;
    this.refillPerMs = refillPerSecond / 1000;
    this.tokens = capacity;
    this.now = now;
    this.last = now();
  }

  take(cost = 1) {
    const now = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + (now - this.last) * this.refillPerMs);
    this.last = now;

    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
