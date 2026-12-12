// A stand-in speech engine for the tests: writes a WAV tone whose length follows the text
// (0.06 s per character), with 0.15 s of silence at both ends, and counts its calls.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const [out, counter] = process.argv.slice(2);
const text = readFileSync(0, "utf8").trim();
if (counter) appendFileSync(counter, text + "\n");
const rate = 22050;
const pad = Math.round(0.15 * rate);
const n = Math.round(Math.max(0.4, [...text].length * 0.06) * rate);
const total = pad * 2 + n;
const b = Buffer.alloc(44 + total * 2);
b.write("RIFF", 0, "ascii");
b.writeUInt32LE(36 + total * 2, 4);
b.write("WAVEfmt ", 8, "ascii");
b.writeUInt32LE(16, 16);
b.writeUInt16LE(1, 20);
b.writeUInt16LE(1, 22);
b.writeUInt32LE(rate, 24);
b.writeUInt32LE(rate * 2, 28);
b.writeUInt16LE(2, 32);
b.writeUInt16LE(16, 34);
b.write("data", 36, "ascii");
b.writeUInt32LE(total * 2, 40);
for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 12000), 44 + (pad + i) * 2);
writeFileSync(out, b);
