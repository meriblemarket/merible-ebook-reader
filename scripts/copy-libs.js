// Copies the reader libraries from node_modules into www/lib so the apps work offline.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www', 'lib');
fs.mkdirSync(out, { recursive: true });

const files = [
  ['jszip/dist/jszip.min.js', 'jszip.min.js'],
  ['epubjs/dist/epub.min.js', 'epub.min.js'],
  ['pdfjs-dist/build/pdf.min.js', 'pdf.min.js'],
  ['pdfjs-dist/build/pdf.worker.min.js', 'pdf.worker.min.js']
];

for (const [src, dest] of files) {
  const from = path.join(root, 'node_modules', src);
  if (!fs.existsSync(from)) { console.warn(`[copy-libs] missing ${src} (run npm install)`); continue; }
  fs.copyFileSync(from, path.join(out, dest));
  console.log(`[copy-libs] ${dest}`);
}
