import * as esbuild from 'esbuild';
import fs from 'fs';
fs.mkdirSync('dist', { recursive: true });
async function page(entry, css, body, title, out) {
  const r = await esbuild.build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', write: false, loader: { '.glb': 'binary' } });
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>${fs.readFileSync(css, 'utf8')}</style></head><body>
${body}
<script>${js}</script></body></html>`;
  fs.writeFileSync(out, html);
  console.log('ok', out, (html.length / 1024 / 1024).toFixed(2), 'MB');
}
await page('src/main.js', 'src/style.css', '<div id="app"></div><aside id="ui"></aside><div id="loading">Carregando mascotes…</div>',
  'Nexus · mascotes 3D', 'dist/previa-mascotes-3d.html');
await page('src/giro.js', 'src/giro.css', fs.readFileSync('src/giro.body.html', 'utf8'), 'Nexus · giro', 'dist/giro-mascote.html');
