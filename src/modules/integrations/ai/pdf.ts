// Pure. Stage 76: the instructions as a PDF file, with the fonts every PDF reader has. Letters are all one width in Courier, so
// a line can be broken exactly where the page ends.
import type { Block } from "./guide";

const [WIDTH, HEIGHT, MARGIN] = [612, 792, 54];
type Line = { text: string; font: "F1" | "F2"; size: number; gap: number; x: number };
const LETTER = 0.6;

/** Long words are cut, since an address or a key name may be wider than the page. */
export function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (let word of text.split(" ")) {
    while (word.length > max) {
      if (line) out.push(line);
      line = "";
      out.push(word.slice(0, max));
      word = word.slice(max);
    }
    if (line && line.length + 1 + word.length > max) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return [...out, line];
}

function lines(blocks: Block[]): Line[] {
  const fit = (size: number, x = 0) => Math.floor((WIDTH - 2 * MARGIN - x) / (size * LETTER));
  const put = (text: string, font: Line["font"], size: number, before: number, x = 0, hang = 0): Line[] =>
    text.split("\n").flatMap((t, i) => {
      const lead = /^ */.exec(t)![0];
      return wrap(t.slice(lead.length), fit(size, x + hang) - lead.length).map((w, j) => ({ text: lead + w, font, size, gap: i + j ? size * 1.35 : size * 1.35 + before, x: x + (j ? hang : 0) }));
    });
  return blocks.flatMap((b) => {
    if (b.kind === "h1") return put(b.text, "F2", 14, 16);
    if (b.kind === "h2") return put(b.text, "F2", 11, 12);
    if (b.kind === "code") return put(b.text, "F1", 8, 4, 10);
    if (b.kind === "fields") return b.rows.flatMap((r) => put(`${r.name}: ${r.about}`, "F1", 9, 2, 0, 12));
    return put(b.text, "F1", 9, 6);
  });
}

/** The characters of our own text that the plain fonts don't have. */
const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/[^\x20-\x7E]/g, "?");
const escaped = (s: string) => plain(s).replace(/[\\()]/g, "\\$&");

export function toPdf(blocks: Block[], title: string): Uint8Array {
  const pages: string[][] = [[]];
  let y = HEIGHT - MARGIN;
  for (const l of lines(blocks)) {
    // A heading stays with what comes after it.
    if (y - l.gap < MARGIN + (l.font === "F2" ? 40 : 0)) {
      pages.push([]);
      y = HEIGHT - MARGIN - l.size;
    } else y -= l.gap;
    pages.at(-1)!.push(`BT /${l.font} ${l.size} Tf ${MARGIN + l.x} ${y.toFixed(1)} Td (${escaped(l.text)}) Tj ET`);
  }
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Title (${escaped(title)}) >>`,
    ...pages.flatMap((p, i) => {
      const body = [...p, `BT /F1 8 Tf ${MARGIN} 30 Td (${escaped(title)}, page ${i + 1} of ${pages.length}) Tj ET`].join("\n");
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`];
    }),
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
