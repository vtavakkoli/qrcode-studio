// Store UTF-8 SVG files without compression. File names are generated locally.
function svgArchive(files) {
  const entries = [], directory = [], encoder = new TextEncoder();
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let b = 0; b < 8; b++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  const u16 = n => [n & 255, (n >>> 8) & 255];
  const u32 = n => [...u16(n), ...u16(n >>> 16)];
  let offset = 0;
  for (const { name, bytes } of files) {
    const filename = encoder.encode(name);
    let crc = -1;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    const fields = [20, 0, 0, 8, 0, 0, 0, 0, 33, 0, ...u32(~crc),
      ...u32(bytes.length), ...u32(bytes.length), ...u16(filename.length), 0, 0];
    const header = Uint8Array.from([80, 75, 3, 4, ...fields, ...filename]);
    entries.push(header, bytes);
    directory.push(Uint8Array.from([80, 75, 1, 2, 20, 0, ...fields, 0, 0, 0, 0, 0, 0,
      ...u32(0), ...u32(offset), ...filename]));
    offset += header.length + bytes.length;
  }
  const size = directory.reduce((sum, entry) => sum + entry.length, 0);
  const end = Uint8Array.from([80, 75, 5, 6, 0, 0, 0, 0, ...u16(files.length),
    ...u16(files.length), ...u32(size), ...u32(offset), 0, 0]);
  return new Blob([...entries, ...directory, end], { type: 'application/zip' });
}

async function generateBatch() {
  const button = $('#batchExport');
  const status = $('#batchStatus');
  const rows = $('#batchText').value.split(/\r?\n/).map((text, i) => ({ text, line: i + 1 }))
    .filter(row => row.text.trim());
  if (!rows.length || rows.length > 100) {
    status.textContent = 'Enter 1–100 nonblank lines.';
    return;
  }
  const files = [];
  const design = { ...state };
  const barcode = design.type === 'barcode';
  const encoder = new TextEncoder();
  let total = 0;
  button.disabled = true;
  try {
    for (const { text, line } of rows) {
      status.textContent = 'Generating ' + (files.length + 1) + ' of ' + rows.length;
      await new Promise(resolve => setTimeout(resolve, 0));
      try {
        if (text.length > 7100) throw new Error('Value too long');
        const svg = barcode ? Barcode128.toSvg(text, {
          foreground: design.fg, background: design.bg, frame: design.frame, frameText: design.frameText
        }) : makeSvg(QRCode.encodeText(text, design.logo ? 'H' : design.ecc, -1), design);
        const bytes = encoder.encode(svg);
        total += bytes.length;
        if (total > 48 * 1024 * 1024) throw new Error('Batch exceeds 48 MiB. Use fewer rows or a smaller logo.');
        const prefix = barcode ? 'code128-' : 'qr-';
        files.push({ name: prefix + String(line).padStart(3, '0') + '.svg', bytes });
      } catch (error) {
        status.textContent = 'Line ' + line + ' · ' + error.message;
        return;
      }
    }
    downloadBlob(svgArchive(files), barcode ? 'barcodes.zip' : 'qr-codes.zip');
    status.textContent = files.length + ' SVG files exported.';
  } finally { button.disabled = false; }
}

$('#batchExport').addEventListener('click', generateBatch);
