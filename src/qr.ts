import qrcode from "qrcode-generator";

const utf8 = (s: string): number[] => Array.from(new TextEncoder().encode(s));

/** A QR code for `text` as an SVG document (black modules on white, with the standard quiet zone). */
export function qrSvg(text: string, ecc: "M" | "H" = "M"): string {
  qrcode.stringToBytes = utf8;
  const qr = qrcode(0, ecc);
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const q = 4;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  const size = n + 2 * q;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#FFFFFF"/><path fill="#000000" d="${d}"/></svg>\n`;
}

/** The dark/light module matrix of the QR code (for tests). */
export function qrMatrix(text: string, ecc: "M" | "H" = "M"): boolean[][] {
  qrcode.stringToBytes = utf8;
  const qr = qrcode(0, ecc);
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
