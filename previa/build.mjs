import * as esbuild from 'esbuild';
import fs from 'fs';
const r = await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, loader: { '.glb': 'binary' } });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const css = fs.readFileSync('src/style.css', 'utf8');
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nexus · mascotes 3D</title><style>${css}</style></head><body>
<div id="app"></div><aside id="ui"></aside><div id="loading">Carregando mascotes…</div>
<script>${js}</script></body></html>`;
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/previa-mascotes-3d.html', html);
console.log('ok', (html.length / 1024 / 1024).toFixed(2), 'MB');
