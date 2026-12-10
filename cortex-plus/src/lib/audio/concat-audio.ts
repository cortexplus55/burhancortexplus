/*
  Bölümün seslerini tek dosyada birleştirme ("Bölümü indir"). 10 Aralık 2026'ya kadar her satır mp3'tü ve mp3 çerçeveleri
  uç uca eklenince oynar. Ses modeli geçişinden (L-0) sonra satırlar WAV: başlıkları uç uca eklemek dosyayı bozar (çoğu
  oynatıcı ilk satırda durur). WAV satırlarının ses verisi tek başlık altında birleşir. Bir bölümde iki biçim karışmaz
  (`audio-cache.ts`); karışırsa birleştirilmez, çağıran transkripti indirir.
*/

export type JoinedAudio = { bytes: Uint8Array; mime: "audio/wav" | "audio/mpeg"; ext: "wav" | "mp3" };

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length && offset + i < bytes.length; i += 1) out += String.fromCharCode(bytes[offset + i]!);
  return out;
}

function u32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0;
}

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

type WavParts = { format: string; data: Uint8Array };

/** WAV dosyasının biçim imzası ve ses verisi; WAV değilse null. */
export function parseWav(bytes: Uint8Array): WavParts | null {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WAVE") return null;
  let offset = 12;
  let format: string | null = null;
  while (offset + 8 <= bytes.length) {
    const id = ascii(bytes, offset, 4);
    const size = u32(bytes, offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      format = [u16(bytes, body), u16(bytes, body + 2), u32(bytes, body + 4), u16(bytes, body + 14)].join(":");
    } else if (id === "data") {
      if (!format) return null;
      return { format, data: bytes.subarray(body, Math.min(bytes.length, body + size)) };
    }
    offset = body + size + (size % 2);
  }
  return null;
}

function wavHeader(format: string, dataLength: number): Uint8Array {
  const [audioFormat, channels, sampleRate, bits] = format.split(":").map(Number) as [number, number, number, number];
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) header[offset + i] = text.charCodeAt(i);
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, audioFormat, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, (sampleRate * channels * bits) / 8, true);
  view.setUint16(32, (channels * bits) / 8, true);
  view.setUint16(34, bits, true);
  write(36, "data");
  view.setUint32(40, dataLength, true);
  return header;
}

/** Satır seslerini tek dosyada birleştirir; biçimler karışık ya da tanınmazsa null. */
export function joinAudio(parts: readonly Uint8Array[]): JoinedAudio | null {
  if (!parts.length) return null;
  const wavs = parts.map(parseWav);
  if (wavs.every((wav) => wav)) {
    const format = wavs[0]!.format;
    if (wavs.some((wav) => wav!.format !== format)) return null;
    const total = wavs.reduce((sum, wav) => sum + wav!.data.length, 0);
    const out = new Uint8Array(44 + total);
    out.set(wavHeader(format, total), 0);
    let offset = 44;
    for (const wav of wavs) {
      out.set(wav!.data, offset);
      offset += wav!.data.length;
    }
    return { bytes: out, mime: "audio/wav", ext: "wav" };
  }
  if (wavs.some((wav) => wav)) return null;
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return { bytes: out, mime: "audio/mpeg", ext: "mp3" };
}
