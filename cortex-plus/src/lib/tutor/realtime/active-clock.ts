import type { RealtimeActivityResponse } from "./config";

type Options = {
  sessionId: string;
  endpoint: string;
  now: () => number;
  fetch: typeof fetch;
  onSnapshot: (snapshot: Extract<RealtimeActivityResponse, { ok: true }>) => void;
  onFailure: (code: string) => void;
};

/**
 * The server owns the ledger and measures intervals. This clock only interpolates
 * its last snapshot for display and requests the next minute while still active.
 * A late pause must never race a resume. Transport retries keep the same sequence.
 */
export class ActiveVoiceClock {
  private sequence = 0;
  private accumulated = 0;
  private since: number | null = null;
  private paidUntil = 0;
  private wanted = false;
  private closed = false;
  private inFlight = false;
  private chain = Promise.resolve(true);
  private controller?: AbortController;

  constructor(private readonly options: Options) {}

  get paused() {
    return !this.wanted;
  }

  get elapsedMs() {
    const delta = this.since === null ? 0 : Math.max(0, this.options.now() - this.since);
    return Math.min(this.accumulated + delta, this.paidUntil);
  }

  close() {
    this.closed = true;
    this.controller?.abort();
    this.accumulated = this.elapsedMs;
    this.since = null;
    this.wanted = false;
  }

  setActive(active: boolean): Promise<boolean> {
    if (this.closed) return Promise.resolve(false);
    const renew = active && !this.inFlight && this.elapsedMs >= this.paidUntil;
    if (this.wanted === active && !renew) return this.chain;
    this.wanted = active;
    if (!active) {
      this.accumulated = this.elapsedMs;
      this.since = null;
    }
    const sequence = ++this.sequence;
    this.inFlight = true;
    this.chain = this.chain.then(async () => {
      if (this.closed) return false;
      const ok = await this.send(sequence, active);
      if (sequence === this.sequence) this.inFlight = false;
      return ok;
    });
    return this.chain;
  }

  private async send(sequence: number, active: boolean): Promise<boolean> {
    const { endpoint, sessionId, fetch, onFailure, onSnapshot, now } = this.options;
    const body = JSON.stringify({ sessionId, sequence, active });
    for (let attempt = 0; attempt < 2 && !this.closed; attempt++) {
      const controller = new AbortController();
      this.controller = controller;
      const timeout = setTimeout(() => controller.abort(), 5_000);
      let data: RealtimeActivityResponse | null = null;
      try {
        const response = await fetch(endpoint + "/activity", {
          method: "POST", body, headers: { "Content-Type": "application/json" },
          keepalive: !active, signal: controller.signal,
        });
        data = await response.json() as RealtimeActivityResponse;
      } catch {
        // Retry with the same sequence, including after a lost acknowledgement.
      } finally {
        clearTimeout(timeout);
      }
      if (this.closed) return false;
      if (data?.ok && data.activeBilling && data.active === active && data.sequence === sequence &&
          Number.isFinite(data.activeMs) && data.activeMs >= 0 && data.paidSeconds >= data.activeMs / 1000 &&
          (!active || data.minute >= 1)) {
        this.accumulated = data.activeMs;
        this.paidUntil = data.paidSeconds * 1000;
        this.since = active && this.wanted ? now() : null;
        onSnapshot(data);
        return true;
      }
      if (data?.ok === false && data.code !== "busy" && data.code !== "failed") {
        onFailure(data.code);
        return false;
      }
    }
    if (!this.closed) onFailure("failed");
    return false;
  }
}
