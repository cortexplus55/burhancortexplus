/** İlk dersteki komutlar için kapalı bir yorumlayıcı. Kaynak hiçbir zaman bir
 * betik motoruna, HTML ayrıştırıcısına, stil sayfasına veya sunucuya verilmez. */
export const examples = {
  Python: "adet = 3\nprint(adet * 4)",
  JavaScript: "const adet = 3;\nconsole.log(adet * 4);",
  HTML: "<h2>Merhaba!</h2>\n<p>İlk sayfam</p>",
  CSS: "p {\n  color: #6448bd;\n  font-size: 20px;\n}",
};
export type Language = keyof typeof examples;
export type Project = { language: Language; files: Record<Language, string> };
export function codeFor(title:string): Language|null {
  if (/\bpython\b/i.test(title)) return "Python";
  if (/\b(javascript|js)\b/i.test(title)) return "JavaScript";
  if (/\bcss\b/i.test(title)) return "CSS";
  if (/\bhtml\b/i.test(title)) return "HTML";
  return null;
}
type Atom = number|string;
type Tag = "h2"|"h3"|"strong"|"p";
export type Preview = { tag:Tag; text:string; color?:string; fontSize?:number };
type Result = {ok:true; output:string; preview?:Preview[]} | {ok:false; line:number; reason:string};

const limits = { size: 3000, rows: 80, tokens: 72, text: 256 };
function stop(message:string): never { throw new Error(message); }
function expression(raw:string, vars:Map<string,Atom>):Atom {
  const parts = raw.match(/"[^"\\\n]*"|'[^'\\\n]*'|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/gu) ?? [];
  if (parts.length > limits.tokens) stop("İfadeyi daha küçük adımlara böl.");
  let i = 0;
  function term(min:number):Atom {
    const t = parts[i++];
    if (!t) stop("Burada bir değer bekleniyor.");
    let left:Atom;
    if (t === "(") {
      left = term(0);
      if (parts[i++] !== ")") stop("Kapanış parantezini kontrol et.");
    } else if (t === "-") {
      const n = term(3);
      if (typeof n !== "number") stop("Eksi işaretinden sonra sayı kullan.");
      left = -n;
    } else if (/^\d/u.test(t)) {
      left = Number(t);
    } else if (/^["']/u.test(t) && t.length >= 2) {
      left = t.slice(1,-1);
    } else if (vars.has(t)) left = vars.get(t)!;
    else stop("Sayı, tırnak içinde metin veya tanımlı değişken kullan.");
    while (i < parts.length) {
      const op = parts[i];
      const power = op === "*" || op === "/" ? 2 : op === "+" || op === "-" ? 1 : -1;
      if (power < min) break;
      i++;
      const right = term(power+1);
      if (op === "+" && typeof left === "string" && typeof right === "string") {
        if (left.length + right.length > limits.text) stop("Metni kısalt.");
        left += right;
        continue;
      }
      if (typeof left !== "number" || typeof right !== "number") stop("Bu alıştırmada iki sayı ya da iki metin kullan.");
      if (op === "/" && !right) stop("Sıfıra bölemezsin. Böleni kontrol et.");
      left = op === "*" ? left*right : op === "/" ? left/right : op === "+" ? left+right : left-right;
    }
    if (typeof left === "number" && (!Number.isFinite(left) || Math.abs(left)>Number.MAX_SAFE_INTEGER))
      stop("Bu örnek için daha küçük bir sayı kullan.");
    if (typeof left === "string" && left.length > limits.text) stop("Metni kısalt.");
    return left;
  }
  const value = term(0);
  if (i !== parts.length) stop("İşleci veya parantezleri kontrol et.");
  return value;
}
export function runLesson(language:Language, source:string):Result {
  let at = 1;
  try {
    if (source.length > limits.size) stop("Bu alıştırmada en çok 3.000 karakter kullan.");
    const lines = source.split("\n");
    if (lines.length > limits.rows) {
      at = limits.rows + 1;
      stop("Bu alıştırmayı 80 satıra sığdır.");
    }
    const vars = new Map<string,Atom>();
    const constants = new Set<string>();
    const output:string[] = [];
    const preview:Preview[] = [];
    let style:Preview|undefined;
    let styleStart = 1;
    for (const [idx,line] of lines.entries()) {
      at = idx + 1;
      const row = line.trim();
      if (!row) continue;
      if (language === "HTML") {
        const match = /^<(h2|h3|strong|p)>([^<>]*)<\/\1>$/u.exec(row);
        if (!match) stop("Her satıra bir h2, h3, strong veya p yaz. Açılış ve kapanış aynı olmalı.");
        preview.push({tag:match[1] as Tag,text:match[2]});
        continue;
      }
      if (language === "CSS") {
        if (!style) {
          const match = /^(p|h2|h3|strong)\s*\{$/u.exec(row);
          if (!match) stop("Önce bir seçici ve açılış ayracı yaz. Örneğin p {");
          styleStart = at;
          style = { tag:match[1] as Tag, text:"İlk sayfam" };
        } else if (row === "}") {
          preview.push(style);
          style = undefined;
        } else {
          const color = /^color\s*:\s*(#[a-f\d]{6}|#[a-f\d]{3}|red|blue|green|purple|teal|black)\s*;?$/iu.exec(row);
          const size = /^font-size\s*:\s*(\d{2})px\s*;?$/u.exec(row);
          if (color) style.color = color[1];
          else if (size && Number(size[1]) >= 12 && Number(size[1]) <= 40) style.fontSize = Number(size[1]);
          else stop("Her satırda color veya 12–40 px arası font-size kullan.");
        }
        continue;
      }
      const js = language === "JavaScript";
      if (row.startsWith(js?"//":"#")) continue;
      const s = js ? row.replace(/;$/u,"") : row;
      const call = (js ? /^console\.log\s*\((.*)\)$/u : /^print\s*\((.*)\)$/u).exec(s);
      if (call) {
        output.push(String(expression(call[1],vars)));
        continue;
      }
      const match = /^(?:(let|const)\s+)?([A-Za-z_]\w*)\s*=\s*(.+)$/u.exec(s);
      if (!match || (!js && match[1])) stop(js ? "Bir değişken tanımla veya console.log(…) kullan." : "Bir değer ata veya print(…) kullan.");
      const [,binding,name,body] = match;
      if (/^(?:let|const|return|class|if|while|for|function|true|false|null|console|print|def|import|in|as|and|or|not|True|False|None)$/u.test(name))
        stop("Bu alıştırmada farklı bir değişken adı kullan.");
      if (js && binding && vars.has(name)) stop("Bu değişken tanımlı. Yeniden tanımlamak yerine değerini değiştir.");
      if (js && !binding && !vars.has(name)) stop("Önce let veya const ile değişkeni tanımla.");
      if (constants.has(name)) stop("Sabit değer değişmez. Değer değişecekse let kullan.");
      vars.set(name,expression(body,vars));
      if (binding === "const") constants.add(name);
    }
    if (style) {
      at = styleStart;
      stop("Burada açılan bloğun sonuna yeni bir satırda } ekle.");
    }
    if (!preview.length && !output.length && !vars.size) stop("Önce örneğini yaz.");
    return {ok:true,output:output.join("\n"),preview:preview.length?preview:undefined};
  } catch (error) {
    return {ok:false,line:at,reason:error instanceof Error ? error.message : "Satırı kontrol et."};
  }
}
