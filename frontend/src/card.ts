// The picture people share: the photo in the air of the chosen hour, with the answer written on it.

export type Card = { place: string; big: string; line: string; pm: number; band: string; hi: boolean };
const W = 1080, H = 1350;

/** Break a sentence into lines that fit. */
function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const longer = out.length ? `${out[out.length - 1]} ${word}` : word;
    if (out.length && ctx.measureText(longer).width <= width) out[out.length - 1] = longer; else out.push(word);
  }
  return out;
}

/** Draw the card and share it as a picture, or save it where sharing pictures is not possible. */
export async function shareCard(view: HTMLCanvasElement | null, c: Card): Promise<"shared" | "saved"> {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0a2c24";
  ctx.fillRect(0, 0, W, H);
  if (view) ctx.drawImage(view, 0, 0, W, H);
  for (const [from, to, y, h] of [["rgba(4,20,16,.82)", "rgba(4,20,16,0)", 0, 720], ["rgba(4,20,16,0)", "rgba(4,20,16,.88)", H - 420, 420]] as const) {
    const shade = ctx.createLinearGradient(0, y, 0, y + h);
    shade.addColorStop(0, from); shade.addColorStop(1, to);
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, W, h);
  }
  const font = (weight: number, size: number) => { ctx.font = `${weight} ${size}px "Anek Latin Variable", "Anek Devanagari Variable", sans-serif`; };
  ctx.fillStyle = "#fff";
  font(600, 40); ctx.fillText(c.place, 72, 120);
  font(650, 92);
  let y = 236;
  for (const line of lines(ctx, c.big, W - 144)) { ctx.fillText(line, 72, y); y += 98; }
  font(400, 42); y += 4;
  for (const line of lines(ctx, c.line, W - 144)) { ctx.fillText(line, 72, y); y += 56; }
  font(300, 170); ctx.fillText(c.pm.toFixed(0), 66, H - 130);
  const wide = ctx.measureText(c.pm.toFixed(0)).width;
  font(600, 44); ctx.fillText(c.band, 96 + wide, H - 186);
  font(400, 34); ctx.fillText("PM2.5, µg/m³", 96 + wide, H - 136);
  font(600, 34); ctx.fillText("biomantra.vercel.app", 72, H - 60);
  font(400, 24); ctx.textAlign = "right"; ctx.fillText("Photo: Him2586, CC BY-SA 3.0", W - 72, H - 60);

  const blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/jpeg", 0.9));
  const file = new File([blob], "biomantra.jpg", { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: `${c.big}. ${c.line} https://biomantra.vercel.app` }); return "shared"; }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return "saved";
}
