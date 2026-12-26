// Writes a fingerprint of each stylesheet and script into docs/index.html, so that a browser never mixes
// files of two releases. Run "npm run stamp" after changing docs/style.css or docs/js/.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const docs = new URL('../docs/', import.meta.url);
const read = (path) => readFileSync(new URL(path, docs), 'utf8');
const versioned = (path) => `${path}?v=${createHash('sha256').update(read(path)).digest('hex').slice(0, 8)}`;

/** The page with up-to-date fingerprints. */
export function stamp(html) {
  const imports = readdirSync(new URL('js/', docs)).filter((f) => f.endsWith('.js') && f !== 'app.js').sort()
    .map((f) => `    "./js/${f}": "./${versioned(`js/${f}`)}"`);
  return html
    .replace(/(<script type="importmap">)[\s\S]*?(<\/script>)/, `$1\n  { "imports": {\n${imports.join(',\n')}\n  } }\n$2`)
    .replace(/href="style\.css[^"]*"/, `href="${versioned('style.css')}"`)
    .replace(/src="js\/app\.js[^"]*"/, `src="${versioned('js/app.js')}"`);
}

export const page = () => read('index.html');

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('index.html', docs), stamp(page()));
