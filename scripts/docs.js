// Turns docs/*.md into pages of the website, and draws its pictures if they are missing.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { marked } from 'marked';
const PAGES = [['index', 'The studio'], ['cli', 'Command line'], ['code', 'JavaScript'], ['goals', 'Writing moves'], ['clips', 'Clip files'], ['weapons', 'Weapons'], ['sprites', '2D sprites'], ['new-models', 'New models'], ['agents', 'For agents']];
const slug = t => t.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
marked.use({ renderer: { heading(t) { const text = this.parser.parseInline(t.tokens); return `<h${t.depth} id="${slug(t.text)}">${text}</h${t.depth}>\n`; } } });
fs.mkdirSync('web/docs', { recursive: true }); for (const f of fs.readdirSync('web/docs')) fs.rmSync(`web/docs/${f}`, { recursive: true });
fs.cpSync('docs/sprites', 'web/docs/sprites', { recursive: true, filter: f => !f.endsWith('.json') });
for (const [name, title] of PAGES) {
  const body = marked.parse(fs.readFileSync(`docs/${name}.md`, 'utf8')).replace(/href="([\w-]+)\.md(#[\w-]+)?"/g, 'href="$1.html$2"').replace(/<table>/g, '<div class="scroll" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>').replace(/<pre>/g, '<pre tabindex="0">');
  fs.writeFileSync(`web/docs/${name}.html`, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Open Sourcicus</title><link rel="icon" href="../icon.svg"><link rel="stylesheet" href="../src/base.css"><link rel="stylesheet" href="../src/site.css"></head>
<body><header class="site"><a class="brand" href="../index.html"><img src="../icon.svg" alt="" width="26" height="26">Open Sourcicus</a><nav><a href="index.html">Guide</a><a href="https://github.com/cocktail-ware/open-sourcicus">GitHub</a></nav><a class="button main" href="../studio/index.html">Open the studio</a></header>
<main class="doc"><nav aria-label="Guide">${PAGES.map(([n, t]) => `<a href="${n}.html"${n === name ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav><article>${body}</article></main></body></html>\n`);
}
if (!fs.existsSync('web/public/pictures/leap.png')) execFileSync(process.execPath, ['scripts/pictures.js'], { stdio: 'inherit' });
