import * as esbuild from 'esbuild';
import fs from 'fs';
fs.mkdirSync('dist', { recursive: true });
async function page(entry, css, body, title, out) {
  const r = await esbuild.build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', write: false, loader: { '.glb': 'binary' } });
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title><style>${fs.readFileSync(css, 'utf8')}</style></head><body>
${body}
<script>${js}</script></body></html>`;
  fs.writeFileSync(out, html);
  console.log('ok', out, (html.length / 1024 / 1024).toFixed(2), 'MB');
}
await page('src/main.js', 'src/style.css', '<div id="app"></div><aside id="ui"></aside><div id="loading">Carregando mascotes…</div>',
  'Nexus · mascotes 3D', 'dist/previa-mascotes-3d.html');
await page('src/giro.js', 'src/giro.css', fs.readFileSync('src/giro.body.html', 'utf8'), 'Nexus · giro', 'dist/giro-mascote.html');

// versão publicável do miniaplicativo: pasta ../dist com index.html + assets (o GLB fica separado e é baixado à parte)
{
  const out = '../dist';
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out + '/assets', { recursive: true });
  await esbuild.build({ entryPoints: { app: 'src/giro.js' }, bundle: true, minify: true, format: 'iife', outdir: out + '/assets',
    loader: { '.glb': 'file' }, assetNames: '[name]-[hash]', publicPath: 'assets' });
  fs.writeFileSync(out + '/assets/app.css', fs.readFileSync('src/giro.css', 'utf8'));
  fs.writeFileSync(out + '/index.html', `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Nexus · mascotes 3D</title><meta name="description" content="Mascotes 3D do Open-NEXUS: gire, personalize e sorteie visuais.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='46' fill='%23FFCC12'/%3E%3Cellipse cx='50' cy='52' rx='26' ry='15' fill='%23fff'/%3E%3Ccircle cx='50' cy='52' r='9' fill='%23FFCC12'/%3E%3C/svg%3E">
<link rel="stylesheet" href="assets/app.css"></head><body>
${fs.readFileSync('src/giro.body.html', 'utf8')}
<script src="assets/app.js"></script></body></html>`);
  fs.writeFileSync(out + '/.nojekyll', '');
  console.log('ok', out, fs.readdirSync(out + '/assets'));
}
