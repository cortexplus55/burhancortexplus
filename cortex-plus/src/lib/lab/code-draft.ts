import { examples, type Language, type Project } from "./code-lab";

// Local and explicitly erasable. Store only code the student wrote, never a
// conversation, prompt, teacher response or output. No shared guest key.
const week = 7 * 24 * 60 * 60 * 1000;
const key = (scope: string) => "cp:code:1:" + scope;
const languages = Object.keys(examples) as Language[];

export function readProject(scope: string, initial: Language): Project | null {
  if (!scope) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(key(scope)) || "null");
    if (!saved) return null;
    const age = Date.now() - saved.at;
    if (!Number.isSafeInteger(saved.at) || age < 0 || age >= week || !languages.includes(saved.language) ||
      !languages.every(lang => typeof saved.files?.[lang] === "string" && saved.files[lang].length <= 3000)) {
      localStorage.removeItem(key(scope));
      return null;
    }
    const files = { ...examples };
    for (const lang of languages) files[lang] = saved.files[lang];
    return { language: saved.initial === initial ? saved.language : initial, files };
  } catch { return null; }
}

export function saveProject(scope: string, initial: Language, project: Project | null) {
  if (!scope) return false;
  try {
    if (!project) localStorage.removeItem(key(scope));
    else localStorage.setItem(key(scope), JSON.stringify({ ...project, at: Date.now(), initial }));
    return true;
  } catch { return false; }
}
