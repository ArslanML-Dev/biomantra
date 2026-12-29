// Prints every Hindi line of the picture view as JSON, for record.py. Needs Node 22.18 or newer.
import { registerHooks } from "node:module";
registerHooks({ resolve: (name, ctx, next) => next(name.startsWith(".") && !/\.\w+$/.test(name) ? `${name}.ts` : name, ctx) });
const { allKeys, wordsOf } = await import("../../src/easy/words.ts");
console.log(JSON.stringify(Object.fromEntries(allKeys().map((k) => [k, wordsOf(k)[1]])), null, 1));
