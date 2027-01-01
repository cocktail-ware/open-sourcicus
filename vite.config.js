import { fileURLToPath } from 'node:url';
const at = p => fileURLToPath(new URL(p, import.meta.url));
export default {
  root: 'web', base: './', publicDir: 'public', server: { host: true, fs: { allow: [at('.')] } },
  build: { outDir: at('dist'), emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200, rollupOptions: { input: { home: at('web/index.html'), studio: at('web/studio/index.html'), docs: at('web/docs/index.html'), ...docs() } } },
};
import fs from 'node:fs';
function docs() { const d = at('web/docs'); return fs.existsSync(d) ? Object.fromEntries(fs.readdirSync(d).filter(f => f.endsWith('.html')).map(f => ['docs-' + f.slice(0, -5), `${d}/${f}`])) : {}; }
