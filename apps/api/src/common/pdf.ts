/**
 * Generateur PDF minimal (texte seul, A4, Helvetica). Aucune dependance
 * externe : le document est construit octet par octet et encode en WinAnsi.
 * Il sert a exporter un dossier d'investigation tel qu'il est stocke.
 */

export interface PdfSection {
  heading?: string;
  lines: string[];
}

function toWinAnsi(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u0153\u0152]/g, (match) => (match === '\u0153' ? 'oe' : 'OE'))
    .replace(/\u20AC/g, 'EUR')
    .replace(/[\u00A0\u202F]/g, ' ')
    .split('')
    .map((character) => (character.charCodeAt(0) <= 0xff ? character : '?'))
    .join('');
}

function escapePdf(value: string): string {
  return toWinAnsi(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrap(text: string, width: number): string[] {
  const paragraphs = text.replace(/\r/g, '').split('\n');
  const output: string[] = [];
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      output.push('');
      continue;
    }
    let current = '';
    for (const word of paragraph.split(/\s+/)) {
      if (!current) {
        current = word;
      } else if (`${current} ${word}`.length <= width) {
        current = `${current} ${word}`;
      } else {
        output.push(current);
        current = word;
      }
    }
    if (current) output.push(current);
  }
  return output;
}

interface RenderLine {
  text: string;
  bold?: boolean;
  size?: number;
  gapBefore?: number;
}

function renderLines(title: string, reference: string, sections: PdfSection[]): RenderLine[] {
  const lines: RenderLine[] = [
    { text: title, bold: true, size: 15 },
    { text: reference, size: 9, gapBefore: 2 },
  ];
  for (const section of sections) {
    if (section.heading) {
      lines.push({ text: section.heading, bold: true, size: 10.5, gapBefore: 10 });
    }
    for (const line of section.lines) {
      for (const wrapped of wrap(line, 92)) {
        lines.push({ text: wrapped, size: 9 });
      }
    }
  }
  return lines;
}

/** Construit un PDF A4 multi-pages et renvoie ses octets. */
export function createPdf(title: string, reference: string, sections: PdfSection[]): Buffer {
  const allLines = renderLines(title, reference, sections);
  const perPage = 58;
  const pages: RenderLine[][] = [];
  for (let index = 0; index < allLines.length; index += perPage) {
    pages.push(allLines.slice(index, index + perPage));
  }
  if (pages.length === 0) pages.push([{ text: title, bold: true, size: 15 }]);

  const pageCount = pages.length;
  const fontRegular = 3;
  const fontBold = 4;
  const firstPage = 5;
  const firstStream = firstPage + pageCount;
  const objects: string[] = [];

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pages
    .map((_, index) => `${firstPage + index} 0 R`)
    .join(' ')}] /Count ${pageCount} >>`;
  objects[fontRegular] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[fontBold] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  pages.forEach((lines, pageIndex) => {
    const pageObject = firstPage + pageIndex;
    const streamObject = firstStream + pageIndex;
    objects[pageObject] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> ` +
      `/Contents ${streamObject} 0 R >>`;

    let y = 800;
    const commands: string[] = [];
    for (const line of lines) {
      y -= line.gapBefore ?? 0;
      const font = line.bold ? 'F2' : 'F1';
      const size = line.size ?? 9;
      commands.push(
        `BT /${font} ${size} Tf 40 ${y.toFixed(1)} Td (${escapePdf(line.text)}) Tj ET`,
      );
      y -= size + 3;
    }
    commands.push(
      `BT /F1 7.5 Tf 40 24 Td (${escapePdf(`REDCORE — page ${pageIndex + 1}/${pageCount}`)}) Tj ET`,
    );
    const stream = commands.join('\n');
    objects[streamObject] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  const maxObject = firstStream + pageCount - 1;
  for (let objectNumber = 1; objectNumber <= maxObject; objectNumber += 1) {
    offsets[objectNumber] = Buffer.byteLength(pdf, 'latin1');
    pdf += `${objectNumber} 0 obj\n${objects[objectNumber] ?? '<< >>'}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${maxObject + 1}\n0000000000 65535 f \n`;
  for (let objectNumber = 1; objectNumber <= maxObject; objectNumber += 1) {
    pdf += `${String(offsets[objectNumber] ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${maxObject + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}
