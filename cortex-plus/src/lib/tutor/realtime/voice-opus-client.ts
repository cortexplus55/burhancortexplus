import { decodeBase64 } from "./voice-playback";

const config = { codec: "opus", sampleRate: 48000, numberOfChannels: 1 };
let supported: Promise<boolean> | undefined;

export function acceptsOpus() {
  if (typeof AudioDecoder === "undefined" || typeof EncodedAudioChunk === "undefined") return false;
  return supported ??= AudioDecoder.isConfigSupported(config).then(result => !!result.supported).catch(() => false);
}

// Keep a continuous decoder per sentence. Do not wait for flush before
// playing the first packet. Drain it before delivering the final audio event.
export function openOpus(output: (pcm: Int16Array) => void) {
  let failed = false;
  let timestamp = 0;
  const fail = () => {
    failed = true;
    supported = Promise.resolve(false); // use PCM for later turns
  };
  const decoder = new AudioDecoder({
    error: fail,
    output: frame => {
      try {
        if (frame.sampleRate !== config.sampleRate || frame.numberOfChannels !== 1) return fail();
        const samples = new Int16Array(frame.numberOfFrames);
        frame.copyTo(samples, { planeIndex: 0, format: "s16-planar" });
        output(samples);
      } catch {
        fail();
      } finally {
        frame.close();
      }
    },
  });
  const close = () => { if (decoder.state !== "closed") decoder.close(); };
  try {
    decoder.configure(config);
  } catch {
    fail();
    close();
  }
  return {
    push(packets: string[]) {
      if (failed) return;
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
        if (!failed) await decoder.flush();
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
