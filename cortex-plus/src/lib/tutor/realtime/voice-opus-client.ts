import { decodeBase64 } from "./voice-playback";

const config = { codec: "opus", sampleRate: 48000, numberOfChannels: 1 };
let supported: Promise<boolean> | undefined;

export function acceptsOpus() {
  if (typeof AudioDecoder === "undefined" || typeof EncodedAudioChunk === "undefined") return false;
  return supported ??= probeOpus();
}

// isConfigSupported does not guarantee that we can obtain samples. Test a
// single 20 ms mono packet (silence from our 24 kHz encoder) locally before
// negotiating either transport. A broken decoder must not delay the first turn.
async function probeOpus(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let probe: ReturnType<typeof openOpus> | undefined;
  const timeout = new Promise<false>(done => { timer = setTimeout(() => done(false), 350); });
  try {
    const info = await Promise.race([AudioDecoder.isConfigSupported(config), timeout]);
    if (!info || !info.supported) return false;
    let count = 0;
    probe = openOpus(samples => { count += samples.length; });
    probe.push(["2P/+"]);
    return await Promise.race([probe.finish(), timeout]) && count === 960;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    probe?.close();
  }
}

// Keep a continuous decoder per sentence. Short sentences drain on flush.
export function openOpus(output: (pcm: Int16Array) => void) {
  let failed = false;
  let timestamp = 0;
  let decoded = false;
  const fail = () => {
    failed = true;
    supported = Promise.resolve(false); // use PCM for later turns
  };
  let decoder: AudioDecoder | undefined;
  // İlk iki ağ grubunda 2 + 6 adet 20 ms kare gelir. İlk kare tek başına
  // çalarken arayüz yenilenirse kalan ses gecikebilir. Hazır kareleri ilk
  // kaynakta birleştir. Yavaş ağda 40 ms sonra eldeki sesle başla.
  let opening: Int16Array[] | null = [];
  let openingTimer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    clearTimeout(openingTimer);
    if (!opening?.length || failed) return;
    const pcm = new Int16Array(opening.reduce((n, frame) => n + frame.length, 0));
    let offset = 0;
    for (const frame of opening) {
      pcm.set(frame, offset);
      offset += frame.length;
    }
    opening = null;
    try { output(pcm); } catch { fail(); }
  };
  const close = () => {
    clearTimeout(openingTimer);
    opening = null;
    if (decoder && decoder.state !== "closed") decoder.close();
  };
  try {
    decoder = new AudioDecoder({
      error: fail,
      output: frame => {
        try {
          if (failed || frame.sampleRate !== config.sampleRate || frame.numberOfChannels !== 1) return fail();
          // WebCodecs guarantees f32-planar conversion. s16-planar is optional
          // and can throw even on a browser that advertises Opus support.
          const floats = new Float32Array(frame.numberOfFrames);
          frame.copyTo(floats, { planeIndex: 0, format: "f32-planar" });
          const samples = new Int16Array(floats.length);
          for (let i = 0; i < floats.length; i++) {
            samples[i] = Math.max(-32768, Math.min(32767, Math.round(floats[i]! * 32768)));
          }
          if (samples.length) {
            decoded = true;
            if (!opening) output(samples);
            else {
              opening.push(samples);
              if (opening.length === 8) start();
              else openingTimer ??= setTimeout(start, 40);
            }
          }
        } catch {
          fail();
        } finally {
          frame.close();
        }
      },
    });
    decoder.configure(config);
  } catch {
    fail();
    close();
  }
  return {
    push(packets: string[]) {
      if (failed || !decoder) return;
      try {
        for (const packet of packets) {
          decoder.decode(new EncodedAudioChunk({ type: "key", timestamp, data: decodeBase64(packet) as Uint8Array<ArrayBuffer> }));
          timestamp += 20_000;
        }
      } catch {
        fail();
      }
    },
    async finish() {
      try {
        if (!failed && decoder) await decoder.flush();
        if (!decoded) fail();
        else start();
      } catch {
        fail();
      } finally {
        close();
      }
      return !failed;
    },
    close,
  };
}
