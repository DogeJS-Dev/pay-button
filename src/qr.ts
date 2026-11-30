import qrcode from 'qrcode-generator';
import { COIN_IMG } from './coin';

const QUIET_ZONE = 4;

/** Error correction: M is the default (about 15% of the code can be damaged). H (about 30%) is used with a centre mark. */
export type QrLevel = 'M' | 'Q' | 'H';

/** Returns the QR module matrix (true = dark) for the text. */
export function qrMatrix(text: string, level: QrLevel = 'M'): boolean[][] {
  const qr = qrcode(0, level);
  qr.addData(text, 'Byte');
  qr.make();
  const size = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) row.push(qr.isDark(r, c));
    rows.push(row);
  }
  return rows;
}

/**
 * The square (in modules, without the quiet zone) that a centre mark covers. About 20% of the width
 * (4% of the area), always an odd number so it sits exactly in the middle of the odd-sized matrix.
 * Level H can restore 30% of the code, so this leaves a wide margin.
 */
export function markBox(modules: number): { start: number; size: number } {
  let size = Math.floor(modules * 0.2);
  if (size % 2 === 0) size++;
  return { start: (modules - size) / 2, size };
}

function escAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Renders a module matrix as an SVG string (dark modules as one path, with quiet zone, optional centre mark). */
export function matrixToSvg(matrix: boolean[][], options: { mark?: boolean; markHref?: string } = {}): string {
  const total = matrix.length + QUIET_ZONE * 2;
  let path = '';
  matrix.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < row.length && row[c]) c++;
      path += `M${start + QUIET_ZONE} ${r + QUIET_ZONE}h${c - start}v1h${-(c - start)}z`;
    }
  });
  let mark = '';
  if (options.mark) {
    const box = markBox(matrix.length);
    const x = box.start + QUIET_ZONE;
    const pad = box.size * 0.14;
    mark =
      `<rect x="${x}" y="${x}" width="${box.size}" height="${box.size}" rx="${(box.size * 0.18).toFixed(2)}" fill="#fff"/>` +
      `<image href="${escAttr(options.markHref ?? COIN_IMG)}" x="${x + pad}" y="${x + pad}" width="${box.size - pad * 2}" height="${box.size - pad * 2}"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR code for the payment">` +
    `<rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#000"/>${mark}</svg>`
  );
}

/** QR code as SVG text. With `mark`, error correction level H is used and the coin mark is drawn in the centre. */
export function qrSvg(text: string, options: { mark?: boolean; markHref?: string } = {}): string {
  return matrixToSvg(qrMatrix(text, options.mark ? 'H' : 'M'), options);
}
