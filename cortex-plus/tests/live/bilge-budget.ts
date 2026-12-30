// QA only. One process, one pre-reserved grant. Rates in billionths of USD,
// per token (STT per started minute). No discount, cache write or paid tool.
// https://developers.openai.com/api/docs/pricing
// https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini
// https://developers.openai.com/api/docs/models/gpt-transcribe
import { closeSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";

const price = { stt: 4_500_000, input: 100, output: 500, speechInput: 600, text: 2400, audio: 20000 };
export const limits = Object.freeze({ input: 32768, output: 4000, speechInput: 2048, speechOutput: 1024 });
const chat = limits.input * price.input + limits.output * price.output;
const speech = limits.speechInput * price.speechInput + limits.speechOutput * (price.text + price.audio);
const reviewed = "2026-12-29";
const cap = 1_000_000_000;
const fail = (reason: string): never => { throw new Error("bilge_budget_" + reason); };

export function quote(turns: number) {
  if (!Number.isInteger(turns) || turns < 1 || turns > 6) fail("turns");
  const utterances = 3 + (turns - 1) * 5;
  return { turns, utterances, stt: turns * 2, llm: turns,
    nanoUSD: turns * (2 * price.stt + chat) + speech * utterances };
}

// Pure review checks do not create a grant or enable a transport.
export function checkReview(grant: Record<string, unknown>, turns: number, now: number) {
  const plan = quote(turns);
  if (!Number.isSafeInteger(now) || typeof grant?.expires !== "number" || typeof grant.nanoUSD !== "number" ||
      grant?.turns !== turns || grant?.rates !== reviewed || grant?.isolated !== true ||
      grant?.approved !== true || grant?.hardLimit !== true || grant?.standard !== true ||
      grant?.tokenBoundsVerified !== true || !Number.isSafeInteger(grant.nanoUSD) ||
      grant.nanoUSD > cap || grant.nanoUSD < plan.nanoUSD || !Number.isSafeInteger(grant.expires) ||
      grant.expires <= now || grant.expires > now + 3_600_000 ||
      now < Date.parse(reviewed) || grant.expires > Date.parse(reviewed) + 86_400_000) return fail("grant");
  return grant.expires;
}

export function reserveOnce(file: string, turns: number) {
  const plan = quote(turns);
  const fd = openSync(file + ".reserved", "wx", 0o600);
  try { writeFileSync(fd, JSON.stringify({ ...plan, reservedAt: Date.now() })); }
  finally { closeSync(fd); }
}

// Only the isolated job can supply a freshly audited grant. Its callers cannot backdate the clock.
export function claimGrant(file: string | undefined, turns: number) {
  if (!file || !isAbsolute(file)) return fail("no_grant");
  file = realpathSync(file);
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const expires = checkReview(raw, turns, Date.now());
  reserveOnce(file, turns);
  const budget = new BilgeBudget(turns, expires, { request: globalThis.fetch, Socket: globalThis.WebSocket });
  blockOutsideTurn();
  return budget;
}

export function blockOutsideTurn() {
  // This test has its own worker. Delayed retries between turns must never see
  // the unguarded transport, even if the test was aborted by the runner.
  globalThis.fetch = async () => fail("outside_turn");
  globalThis.WebSocket = class { constructor() { fail("outside_turn"); } } as unknown as typeof WebSocket;
}

// Refuse compressed, partial, noncanonical or excessive input before multipart upload.
function validWav(b: Buffer, seconds: number) {
  return b.length > 44 && b.length <= 44 + 32000 * seconds && b.length % 2 === 0 &&
    b.toString("ascii", 0, 4) === "RIFF" && b.readUInt32LE(4) === b.length - 8 &&
    b.toString("ascii", 8, 16) === "WAVEfmt " && b.readUInt32LE(16) === 16 &&
    b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === 1 && b.readUInt32LE(24) === 16000 &&
    b.readUInt32LE(28) === 32000 && b.readUInt16LE(32) === 2 && b.readUInt16LE(34) === 16 &&
    b.toString("ascii", 36, 40) === "data" && b.readUInt32LE(40) === b.length - 44;
}

// No prompts, audio, IDs, headers or response bodies in the reconciliation file.
// An observed unit is not an invoice. Null remains unknown even on an interrupted turn.
type Purpose = "qa_student_audio" | "student_stt" | "teaching" | "teacher_audio" | "qa_answer_stt";
type Meter = {
  turn: number; call: number; scope: "qa" | "lesson"; purpose: Purpose; model: string;
  reservedNanoUSD: number; billedNanoUSD: null;
  usage: { seconds: number } | { inputTokens: number; outputTokens: number; audioTokens?: number; textTokens?: number } | null;
};
const positive = (value: unknown, limit: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= limit;

async function readChatUsage(response: Response, row: Meter) {
  // A clone leaves first-audio timing and the SDK stream intact.
  const lines = (await response.text()).split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim());
  if (lines.pop() !== "[DONE]") fail("chat_incomplete");
  const reports = lines.map(l => JSON.parse(l).usage).filter(Boolean);
  const u = reports[0];
  if (reports.length !== 1 || !positive(u?.prompt_tokens, limits.input) || !positive(u?.completion_tokens, limits.output) ||
      u.total_tokens !== u.prompt_tokens + u.completion_tokens) fail("chat_usage");
  row.usage = { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens };
}

let active = false;
export class BilgeBudget {
  readonly plan: ReturnType<typeof quote>;
  private next = 0;
  private closed = false;
  private committed = 0;
  private readonly calls: Meter[] = [];
  get usage() { return structuredClone(this.calls); }
  constructor(turns: number, private readonly expires: number,
    private readonly transport?: { request: typeof fetch; Socket: typeof WebSocket }) {
    this.plan = Object.freeze(quote(turns));
    if (!Number.isSafeInteger(expires) || this.plan.nanoUSD > cap || LIVE_MODELS.content !== "gpt-6-luna" ||
        LIVE_MODELS.speech !== "gpt-realtime-2.1-mini" || LIVE_MODELS.transcribe !== "gpt-transcribe") fail("prices");
  }

  get state() { return { turns: this.next, committed: this.committed, closed: this.closed }; }

  async turn<T>(index: number, run: () => Promise<T>): Promise<T> {
    const check = (condition: unknown, reason: string) => {
      if (!condition || this.closed || Date.now() >= this.expires) {
        this.closed = true;
        fail(reason);
      }
    };
    check(!active && index === this.next && index < this.plan.turns, "order");
    active = true;
    const previous = { request: globalThis.fetch, Socket: globalThis.WebSocket };
    const { request, Socket } = this.transport ?? previous;
    let stt = 0, llm = 0, opened = 0, sent = 0, completed = 0, finished = false;
    const utterances = new Set<string>();
    const max = index === 0 ? 3 : 5;
    let chatReport: Promise<void> | undefined;
    const debit = (amount: number, purpose: Purpose, model: string) => {
      check(!finished && this.committed + amount <= this.plan.nanoUSD, "exhausted");
      this.committed += amount; // never release on a timeout, disconnect, aborted or unknown outcome
      const row: Meter = { turn: index + 1, call: this.calls.length + 1, purpose, model,
        scope: purpose.startsWith("qa_") ? "qa" : "lesson", reservedNanoUSD: amount, billedNanoUSD: null, usage: null };
      this.calls.push(row);
      return row;
    };
    const stop = () => { this.closed = true; };
    try {
      globalThis.fetch = async (input, init) => {
        try {
          const req = new Request(input, init);
          // OpenAI SDK multipart capability check. No network involved.
          if (req.method === "GET" && req.url === "data:,") return new Response("");
          check(!finished && req.method === "POST", "method");
          let row: Meter;
          if (req.url === "https://api.openai.com/v1/audio/transcriptions") {
            const n = ++stt;
            check((n === 1 && sent === 1 && !llm) || (n === 2 && llm === 1 && sent > 1), "stt_retry");
            const form = await req.clone().formData();
            const file = form.get("file");
            check(form.get("model") === LIVE_MODELS.transcribe && form.getAll("file").length === 1 &&
              form.getAll("model").length === 1 && file instanceof File && file.type === "audio/wav" &&
              validWav(Buffer.from(await file.arrayBuffer()), n === 1 ? 20 : 60), "audio");
            if (n === 2) await chatReport;
            row = debit(price.stt, n === 1 ? "student_stt" : "qa_answer_stt", LIVE_MODELS.transcribe);
          } else {
            check(req.url === "https://api.openai.com/v1/chat/completions" &&
              stt === 1 && ++llm === 1, "chat_retry");
            const raw = await req.clone().text();
            const body = JSON.parse(raw);
            // Count all serialized UTF-8 bytes conservatively, including the tool schema,
            // and reserve framing space. No image/audio inputs or extended pricing.
            check(body.model === LIVE_MODELS.content && body.max_completion_tokens === limits.output &&
              body.reasoning_effort === "none" && body.stream === true && body.stream_options?.include_usage === true &&
              Object.keys(body).every(k => ["model","messages","stream","stream_options","reasoning_effort",
                "max_completion_tokens","tools","tool_choice"].includes(k)) &&
              Array.isArray(body.messages) && body.messages.length <= 10 &&
              body.messages.every((m: { content: unknown }) => typeof m.content === "string") &&
              (!body.tools || (body.tools.length === 1 && body.tools[0].type === "function")) &&
              Buffer.byteLength(raw) + 1024 <= limits.input, "chat_bounds");
            row = debit(chat, "teaching", LIVE_MODELS.content);
          }
          const response = await request(req, { redirect: "error" });
          check(response.ok && !response.redirected, "http");
          if (row.purpose === "teaching") {
            chatReport = readChatUsage(response.clone(), row).catch(stop);
          } else {
            const usage = (await response.clone().json()).usage;
            check(usage?.type === "duration" && Number.isFinite(usage.seconds) && usage.seconds > 0 &&
              usage.seconds <= (row.purpose === "student_stt" ? 20 : 60), "stt_usage");
            row.usage = { seconds: usage.seconds };
          }
          return response;
        } catch (e) { stop(); throw e; }
      };
      globalThis.WebSocket = class extends Socket {
        private packet: string[] = [];
        private row?: Meter;
        constructor(url: string | URL, config?: string | string[]) {
          check(!finished && String(url) === "wss://api.openai.com/v1/realtime?model=" + LIVE_MODELS.speech &&
            ++opened <= max, "socket");
          super(url, config);
          check(!Object.hasOwn(this, "send"), "socket_transport");
          let complete = false;
          this.addEventListener("error", stop);
          this.addEventListener("close", () => { if (!complete) stop(); });
          this.addEventListener("message", event => {
            try {
              const msg = JSON.parse(String(event.data));
              if (msg.type === "error") stop();
              if (msg.type === "response.done") {
                const usage = msg.response?.usage;
                const detail = usage?.output_token_details;
                if (complete || !this.row || !positive(detail?.audio_tokens, limits.speechOutput) ||
                    !Number.isSafeInteger(detail.text_tokens) || detail.text_tokens < 0 ||
                    detail.audio_tokens + detail.text_tokens !== usage.output_tokens) return stop();
                complete = msg.response?.status === "completed" &&
                  Number.isSafeInteger(usage?.input_tokens) && usage.input_tokens > 0 && usage.input_tokens <= limits.speechInput &&
                  Number.isSafeInteger(usage?.output_tokens) && usage.output_tokens > 0 && usage.output_tokens <= limits.speechOutput;
                if (!complete) stop();
                else {
                  completed++;
                  this.row.usage = { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens,
                    audioTokens: detail.audio_tokens, textTokens: detail.text_tokens };
                }
              }
            } catch { stop(); }
          });
        }
        send(payload: string) {
          try {
            check(!finished && typeof payload === "string" && this.packet.length < 3, "event");
            const e = JSON.parse(payload);
            if (!this.packet.length) {
              check(e.type === "session.update" && e.session?.audio?.output?.voice === "marin" &&
                e.session.audio.input?.turn_detection === null && !e.session.tools && e.session.max_output_tokens === undefined &&
                JSON.stringify(e.session.output_modalities) === '["audio"]',
              "session");
              e.session.max_output_tokens = limits.speechOutput;
            } else if (this.packet.length === 1) {
              const text = e.item?.content?.[0]?.text;
              check(e.type === "conversation.item.create" && e.item?.content?.length === 1 &&
                e.item.content[0].type === "input_text" && typeof text === "string" &&
                text.trim() && text.length <= 160 && !utterances.has(text), "speech_retry");
              utterances.add(text);
            } else {
              check(e.type === "response.create" && e.response === undefined &&
                (sent ? llm === 1 && stt === 1 : !stt && !llm), "sequence");
              e.response = { max_output_tokens: limits.speechOutput };
            }
            this.packet.push(JSON.stringify(e));
            if (this.packet.length === 3) {
              check(Buffer.byteLength(this.packet.join("")) + 512 <= limits.speechInput && ++sent <= max, "speech_bounds");
              this.row = debit(speech, sent === 1 ? "qa_student_audio" : "teacher_audio", LIVE_MODELS.speech);
              for (const raw of this.packet) super.send(raw);
            }
          } catch (e) { stop(); throw e; }
        }
      };
      const result = await run();
      await chatReport;
      check(this.calls.every(row => row.usage !== null) && stt === 2 && llm === 1 && sent === opened && sent === completed && sent >= 2, "incomplete");
      this.next++;
      if (this.next === this.plan.turns) stop();
      return result;
    } catch (error) {
      stop();
      throw error;
    } finally {
      finished = true;
      globalThis.fetch = previous.request;
      globalThis.WebSocket = previous.Socket;
      active = false;
    }
  }
}
