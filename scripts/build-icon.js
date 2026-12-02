'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const pngToIco = require('png-to-ico');

(async () => {
  const root = path.resolve(__dirname, '..');
  const source = path.join(root, 'assets', 'zstack-mark.svg');
  const output = path.join(root, 'assets', 'zstack.ico');
  if (!fs.existsSync(source)) throw new Error('ZStack SVG brand mark is missing.');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'zstack-icon-'));
  try {
    const sizes = [16, 24, 32, 48, 64, 128, 256];
    const pngs = [];
    for (const size of sizes) {
      const file = path.join(temp, `zstack-${size}.png`);
      await sharp(source).resize(size, size, { fit: 'contain' }).png().toFile(file);
      pngs.push(file);
    }
    const ico = await pngToIco(pngs);
    fs.writeFileSync(output, ico);
    console.log(`Generated Windows icon: ${output} (${sizes.join(', ')} px)`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(error => {
  console.error('Could not generate ZStack Windows icon:', error);
  process.exit(1);
});
