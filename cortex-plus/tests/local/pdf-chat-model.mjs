// Only loaded in the loopback-only Next test child. A response is possible
// only if the real request contains all five correct source page labels.
import assert from "node:assert/strict";
assert.equal(process.env.OPENAI_API_KEY, "local-test-only");
assert.equal(process.env.SUPABASE_SECRET_KEY, "local-test-only");
const localFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["127.0.0.1", "localhost", "::1", "[::1]"].includes(url.hostname)) return localFetch(input, init);
  assert.equal(url.href, "https://api.openai.com/v1/chat/completions");
  const request = new Request(input, init);
  assert.equal(request.headers.get("authorization"), "Bearer local-test-only");
  const body = await request.json();
  const system = body.messages.map(m => m.content).join("\n");
  if (!body.stream && body.response_format?.type === "json_object") {
    assert.match(system, /approved/);
    assert.match(JSON.stringify(body.messages), /Beyincik vücudun dengesini sağlar/);
    const verdict = { approved: true, issues: [] };
    console.log("Local educational validator double");
    return Response.json({ choices: [{ message: { role: "assistant", content: JSON.stringify(verdict) } }] });
  }
  const pages = [...system.matchAll(/Fizyoloji\.pdf · s\.(\d+):/g)].map(m => Number(m[1]));
  console.log("Local PDF model double received pages", pages);
  assert.deepEqual(pages, [11,12,13,14,15]);
  const sections = system.split(/Fizyoloji\.pdf · s\.\d+:/g).slice(1);
  const headings = [
    "Orta Beyin, Arka Beyin ve Omurilik", "Refleks ve Refleks Yayı",
    "Çevresel Sinir Sistemi ve Rahatsızlıklar", "Endokrin Sistem ve Hormonlar", "Hipotalamus ve Hipofiz",
  ];
  headings.forEach((title, i) => assert.ok(sections[i].replace(/\s+/gu, " ").includes(title), title));
  assert.ok(body.stream);
  const content = "Belgeden: Beyincik vücudun dengesini sağlar. İstemli hareketlerin düzgün ve uyumlu yapılmasını düzenler [1].";
  const delta = { id: "local-chat", model: "local", object: "chat.completion.chunk",
    choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] };
  return new Response("data: " + JSON.stringify(delta) + "\n\ndata: [DONE]\n\n", {
    headers: { "content-type": "text/event-stream" },
  });
};
