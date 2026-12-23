import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
export function verifyVisibleContent(root = process.cwd()) {
  const forbidden = /new\s+flyers?\b|new\s+at\s+ohgs\b|see\s+the\s+latest\s+flyers\b|matangazo\s+mapya\b|mpya\s+ohgs\b/i;
  const files = fs.readdirSync(root).filter(f => f.endsWith('.html') || f === 'ohgs-deployment-check.js');
  for (const file of files) {
    const source = fs.readFileSync(path.join(root,file),'utf8').replace(/<!--[\s\S]*?-->/g,'');
    if (forbidden.test(source)) throw new Error('Outdated artwork announcement found in ' + file + '. Upload the current website files together.');
  }
  return files.length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) console.log('Visible content check passed: ' + verifyVisibleContent() + ' customer/diagnostic files contain no old artwork announcement labels.');
