// Collects every English sentence on the website that also has a Hindi one, and writes them to backend/app/words.json.
// The server translates that list into ten more languages (backend/app/languages.py).
// `npm run words` writes the file; `npm run build` stops if it is out of date.
// A number or name inside a sentence becomes {0}, {1}: "PM2.5 is {0} then". Text is kept one sentence at a time.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const HINDI = /[\u0900-\u097f]/, found = new Set();
const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : []; });

function keep(text) {
  const clean = text.replace(/\s+/g, " ").replace(/([.?!])(\{\d+\})/g, "$1 $2").trim();
  if (HINDI.test(clean) || clean.startsWith("/")) return;
  for (const one of clean.split(/(?<=[.?!])\s+/)) {
    let n = 0;
    const sentence = one.replace(/\{\d+\}/g, () => `{${n++}}`);
    if (/[A-Za-z]{2}/.test(sentence.replace(/\{\d+\}/g, ""))) found.add(sentence);
  }
}
const template = (n) => n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join("");

/** Every sentence inside a piece of code, without looking into conditions or attributes such as class names. */
function sentences(n) {
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) keep(n.text);
  else if (ts.isTemplateExpression(n)) { keep(template(n)); n.templateSpans.forEach((s) => sentences(s.expression)); }
  else if (ts.isConditionalExpression(n)) { sentences(n.whenTrue); sentences(n.whenFalse); }
  else if (ts.isJsxElement(n) || ts.isJsxFragment(n)) n.children.forEach(sentences);
  else if (ts.isBinaryExpression(n) && n.operatorToken.kind !== ts.SyntaxKind.PlusToken) sentences(n.right);
  else if (ts.isBinaryExpression(n)) { sentences(n.left); sentences(n.right); }
  else if (ts.isParenthesizedExpression(n) || ts.isJsxExpression(n)) n.expression && sentences(n.expression);
  else if (ts.isArrayLiteralExpression(n)) n.elements.forEach(sentences);
}
const name = (p) => (p.name && (p.name.text ?? "")) || "";

/** English is the side without Hindi letters: `hi ? "…" : "…"`, ["…", "…"] or { en: "…", hi: "…" }. */
function visit(n, src) {
  const hindi = (x) => HINDI.test(x.getText(src));
  if (ts.isConditionalExpression(n) && hindi(n.whenTrue) !== hindi(n.whenFalse)) sentences(hindi(n.whenTrue) ? n.whenFalse : n.whenTrue);
  if (ts.isArrayLiteralExpression(n) && n.elements.length === 2 && hindi(n.elements[0]) !== hindi(n.elements[1])) sentences(n.elements[hindi(n.elements[0]) ? 1 : 0]);
  if (ts.isObjectLiteralExpression(n)) {
    const en = n.properties.find((p) => name(p) === "en"), hi = n.properties.find((p) => name(p) === "hi");
    if (en && hi && hindi(hi)) sentences(en.initializer);
  }
  ts.forEachChild(n, (c) => visit(c, src));
}

const root = new URL("../", import.meta.url).pathname;
for (const f of files(join(root, "src"))) {
  const src = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  visit(src, src);
}
const list = [...found].sort(), out = join(root, "../backend/app/words.json"), text = JSON.stringify(list).replaceAll('","', '",\n"') + "\n";
if (!process.argv.includes("--check")) { writeFileSync(out, text); console.log(`${list.length} sentences to translate`); }
else if (existsSync(out) && readFileSync(out, "utf8") !== text) { console.error("The site's words changed. Run `npm run words` and commit backend/app/words.json."); process.exit(1); }
