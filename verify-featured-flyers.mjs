import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function verifyFeaturedFlyers(root = process.cwd()) {
  const stems = ['ohgs-ingco-rain-gear-dec2026', 'ohgs-christmas-machine-promo-dec2026'];
  const required = stems.flatMap(stem => [stem + '.jpg', ...[480, 768, 1290].map(width => stem + '-' + width + '.webp')]);
  for (const name of required) {
    const asset = path.join(root, 'media', 'flyers', name);
    if (!fs.existsSync(asset)) throw Error('Missing featured flyer: media/flyers/' + name + '. Upload the complete new media/flyers files.');
    const data = fs.readFileSync(asset);
    const valid = name.endsWith('.jpg') ? data[0] === 255 && data[1] === 216 && data[2] === 255 : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
    if (data.length < 1000 || !valid) throw Error('Invalid flyer image: media/flyers/' + name);
  }
  const pages = ["product-ingco-rain-gear.html", "product-ingco-rain-coat.html", "product-ingco-rain-suit.html", "product-ingco-gum-boots.html", "christmas-machine-offer.html"];
  for (const page of pages) if (!fs.existsSync(path.join(root, page))) throw Error('Missing flyer detail page: ' + page + '. Upload all root files.');
  return required.length + pages.length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  console.log('Featured flyer check passed: ' + verifyFeaturedFlyers() + ' new images/page files are present and valid.');
}
