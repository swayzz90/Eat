// Erzeugt ein Kamerabild (Y4M) mit einem EAN-13-Strichcode für den Scanner-Test
import { writeFileSync } from 'node:fs';
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const inv = s => [...s].map(c => (c === '1' ? '0' : '1')).join('');
export function bars(ean) {
  const d = [...ean].map(Number);
  const left = d.slice(1, 7).map((x, i) => (PAR[d[0]][i] === 'L' ? L[x] : [...inv(L[x])].reverse().join(''))).join('');
  return `101${left}01010${d.slice(7).map(x => inv(L[x])).join('')}101`;
}
export function writeCamera(path, ean, w = 720, h = 1280) {
  const code = bars(ean), unit = 4, x0 = (w - code.length * unit) >> 1, Y = Buffer.alloc(w * h, 225);
  for (let y = 530; y < 750; y++) for (let i = 0; i < code.length; i++) if (code[i] === '1') Y.fill(25, y * w + x0 + i * unit, y * w + x0 + (i + 1) * unit);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Y, Buffer.alloc(w * h / 2, 128)]);
  writeFileSync(path, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420mpeg2\n`), ...Array(5).fill(frame)]));
}
