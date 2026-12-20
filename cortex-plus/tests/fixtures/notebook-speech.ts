type Utterance = {
  text: string;
  rate: number;
  voice: SpeechSynthesisVoice;
  onstart(): void;
  onboundary(event: { name: string; charIndex: number }): void;
  onend(): void;
};

declare global {
  interface Window {
    enableNotebookVoice: () => void;
    notebookSpeech: { text: string; rate: number; word: (index: number) => void; end: () => void }[];
  }
}

// Gerçek cihaz sesi gerekmez. İptal edilen isteğin olaylarını da sonradan gönderebiliriz.
export function installSpeech(late = false) {
  localStorage.setItem("cp:ders:gorunum", "defter");
  window.notebookSpeech = [];
  const voice = { name: "Tolga", lang: "tr-TR", localService: true, default: true, voiceURI: "tr-test" };
  let active: Utterance | null = null;
  const synth = Object.assign(new EventTarget(), {
    pending: false, paused: false,
    getVoices: () => late ? [] : [voice],
    cancel() { active = null; },
    speak(item: Utterance) {
      if (item.voice !== voice || active) throw new Error("Ses seçimi veya sıra hatalı");
      active = item;
      const { text, rate, onboundary, onend } = item;
      window.notebookSpeech.push({
        text, rate,
        word: (index) => onboundary({ name: "word", charIndex: index }),
        end: () => {
          if (active === item) active = null;
          onend();
        },
      });
      item.onstart();
    },
  });
  window.enableNotebookVoice = () => {
    late = false;
    synth.dispatchEvent(new Event("voiceschanged"));
  };
  Object.defineProperty(synth, "speaking", { get: () => active !== null });
  Object.defineProperties(window, {
    speechSynthesis: { configurable: true, value: synth },
    SpeechSynthesisUtterance: { configurable: true, value: class {
      text: string;
      constructor(text: string) { this.text = text; }
    } },
  });
}
