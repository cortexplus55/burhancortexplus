import { PODCAST_LENGTHS, type PodcastLength } from "./podcast-formats";
import { flattenLines, type PodcastChapter } from "./podcast-script";

export type PrepRecording = {prepId:string; topicId:string; length:PodcastLength; script:string};
export type PrepMark = {id:string;revision:string|null;step?:number;offsetMs?:number;speed?:number};

export function prepRecordingKey(key?:string) {
  const [prepId,topicId,length,...tail] = key?.split(":") ?? [];
  const format = PODCAST_LENGTHS.find(item=>item===length);
  if (!format || tail.length || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(prepId)
    || !/^[0-9a-z_-]{1,64}$/i.test(topicId)) return null;
  return {prepId,topicId,length:format};
}

// The same prep may have a plain recording and one with a listening check.
// Never use a timestamp, title or duration as a proxy for the actual script.
export async function recordingDigest(chapters:PodcastChapter[]) {
  const content = flattenLines(chapters).map(l=>[l.chapterIndex,l.speaker,l.text,l.spoken,l.beat]);
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(content)));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}
