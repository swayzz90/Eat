// Strichcode lesen. Safari hat dafür keine eingebaute Funktion, deshalb liegt ZXing (WebAssembly) in der App.
let ready;
function engine() {
  ready ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing-reader.js';
    s.onload = () => {
      window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => new URL('vendor/' + f, document.baseURI).href }, fireImmediately: true }).then(() => ok(window.ZXingWASM), no);
    };
    s.onerror = () => { ready = null; no(new Error('Der Scanner konnte nicht geladen werden.')); };
    document.head.append(s);
  });
  return ready;
}
const OPTIONS = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 };

// Prüfziffer von EAN-8, UPC-A und EAN-13
export function validEan(code) {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const d = [...code].map(Number), check = d.pop();
  const sum = d.reverse().reduce((a, x, i) => a + x * (i % 2 ? 1 : 3), 0);
  return (10 - sum % 10) % 10 === check;
}

async function read(image) {
  const z = await engine();
  const hit = (await z.readBarcodes(image, OPTIONS)).find(r => r.isValid !== false && validEan(r.text));
  return hit ? hit.text : null;
}

export async function readPhoto(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  // Große Fotos verkleinern, sonst rechnet das iPhone sekundenlang
  for (const max of [1600, 900]) {
    const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, c.width, c.height);
    const code = await read(x.getImageData(0, 0, c.width, c.height));
    if (code) return code;
  }
  return null;
}

const SETTLE = 800;

// Startet die Kamera im Video-Element. found(code) wird einmal gerufen. Gibt eine Funktion zum Beenden zurück.
export async function startCamera(video, found) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser gibt die Kamera nicht frei.');
  let stream, stopped = false;
  const stop = () => { stopped = true; stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Die Kamera ist nicht freigegeben. Du kannst die Nummer unten eintippen oder ein Foto wählen.' : 'Die Kamera lässt sich nicht öffnen.');
  }
  // Wurde der Scanner schon geschlossen, während die Freigabe-Frage offen war?
  if (!video.isConnected) { stop(); return stop; }
  video.srcObject = stream;
  await video.play().catch(() => {});
  // iPhones mit mehreren Linsen beginnen im Weitwinkel (0,5x) und springen dann auf 1x. Das Bild erscheint erst danach.
  setTimeout(() => video.classList.add('ready'), SETTLE);
  engine().catch(() => {});
  const canvas = document.createElement('canvas'), x = canvas.getContext('2d', { willReadFrequently: true });
  let last = null;
  const tick = async () => {
    if (stopped) return;
    if (video.videoWidth) {
      // Nur die Bildmitte lesen: schneller, und Codes von Nachbarprodukten stören nicht
      const vw = video.videoWidth, vh = video.videoHeight, box = video.getBoundingClientRect();
      const scale = Math.max(box.width / vw, box.height / vh);
      const w = Math.min(vw, box.width * .95 / scale), hh = Math.min(vh, box.width * .7 / scale);
      canvas.width = Math.min(1000, Math.round(w)); canvas.height = Math.round(canvas.width * hh / w);
      x.drawImage(video, (vw - w) / 2, (vh - hh) / 2, w, hh, 0, 0, canvas.width, canvas.height);
      try {
        const code = await read(x.getImageData(0, 0, canvas.width, canvas.height));
        // Erst wenn zwei Bilder denselben Code ergeben, gilt er
        if (code && code === last && !stopped) { stop(); found(code); return; }
        if (code) last = code;
      } catch { /* einzelnes Bild nicht lesbar, weiter */ }
    }
    setTimeout(tick, last ? 40 : 120);
  };
  tick();
  return stop;
}
