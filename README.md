# Mascotes Nexus em 3D (v2)

![Mascotes](docs/render-mascotes.png)

Modelos gerados por código (SDF + marching cubes), com esqueleto e animações, prontos para app (glTF 2.0 / GLB).

## Arquivos
- `previa/dist/previa-mascotes-3d.html`: abre direto no navegador (offline). Praça onde o Mago e o Cowboy passeiam sozinhos, se cumprimentam e fazem gestos. Clique num mascote para selecionar, clique no chão para ele ir até lá, troque chapéu, olhos e cores no painel.
- `modelos/nexus-avatar.glb`: avatar completo, com todos os chapéus e estilos de olhos (o app liga/desliga).
- `modelos/mago.glb`, `modelos/cowboy.glb`: versões enxutas, só com o chapéu e os olhos de cada um.
- `gerador/`: Python que gera tudo (`python build.py ../modelos`; precisa de numpy, scipy, scikit-image, fast-simplification).
- `previa/` (`npm install` e `npm run build`): código da prévia (three.js + esbuild).

## Miniaplicativo de giro
`previa/dist/giro-mascote.html` (abre offline): mascote girando no acabamento digital, sobre fundo branco, com sorteio aleatório de chapéu, olhos, cores e animação. Há controles para a velocidade de giro (voltas por minuto e sentido), o intervalo entre trocas, o que pode ser sorteado, o acabamento, a cor do fundo, a altura da câmera e uma legenda opcional. O botão "Gravar vídeo" baixa o que está na tela (MP4 no Chrome/Edge, WebM nos outros). Atalhos: espaço sorteia um visual novo e H esconde o painel. O painel da esquerda permite personalizar à mão (modelo base, chapéu, olhos, animação e as cinco cores); escolher algo ali pausa as trocas automáticas. Dá para girar o mascote arrastando com o mouse ou o dedo (com inércia ao soltar), dar zoom com a roda ou com pinça e voltar ao enquadramento com duplo clique. No celular, os dois painéis viram gavetas abertas por uma barra no rodapé (🎨 Personalizar, 🎲 sortear, ⚙️ Controles).

### Publicar
A pasta `dist/` é o miniaplicativo pronto para hospedar (`index.html` + `assets/`, com o modelo GLB separado). Basta enviar a pasta inteira para qualquer hospedagem estática: GitHub Pages, Netlify (arrastar a pasta em app.netlify.com/drop), Vercel ou o servidor da UFF. Ela precisa ser servida por HTTP; abrindo o `index.html` direto do disco o navegador bloqueia o carregamento do modelo (para uso offline, use `previa/dist/giro-mascote.html`). Para gerar de novo: `cd previa && npm install && npm run build`.

## Estrutura do modelo
- Unidade: metros. Altura ~1,0 m até o topo da cabeça (~1,27 m com chapéu de mago). Olha para +Z.
- Esqueleto (12 juntas): `raiz, quadril, tronco, cabeca, chapeu, chapeu_ponta, braco_E, mao_E, braco_D, mao_D, perna_E, perna_D` (E = esquerda do personagem).
- Os braços são peças separadas que giram no ombro (como em um boneco de vinil), então não esticam nem "grudam" no tronco ao levantar.
- A cabeça é uma peça separada que flutua sobre o corpo (como na referência), presa à junta `cabeca`.
- Malhas (nós filhos de `Nexus`): `corpo`, `cabeca`, `olhos_dois_cilios`, `olhos_dois_simples`, `olhos_ciclope`, `chapeu_mago`, `chapeu_cowboy`, `chapeu_bone`, `chapeu_cartola`, `chapeu_gorro`, `chapeu_coroa`, `chapeu_antena`. Para customizar, deixe visível um `olhos_*` e um `chapeu_*`.
- Materiais (troque a cor para customizar): `corpo`, `chapeu`, `detalhe` (pompom, faixa, joias, antena), `olhos`, `cilios`. Corpo e chapéus usam verniz (clearcoat) para o visual de vinil; olhos são "impressos" (unlit).
- Expressões (morph targets nos olhos): `piscar` e `feliz` (olhos em arco ^^). Regras por tipo de olho, já gravadas nos clipes: o olho único (`olhos_ciclope`) nunca fica fechado numa pose, só pisca; os de dois olhos podem fechar em arco, mas abrem por um instante uma vez por volta e piscam quando estão abertos.

## Animações (todas em loop, sem deslocamento: o app move o personagem)
`parado`, `andar` (~0,5 m/s), `correr` (~1,2 m/s), `acenar`, `comemorar`, `dancar`, `pensar`, `apontar`, `orgulho`, `triste`.

## Acabamentos
A prévia tem três acabamentos por personagem (painel "Acabamento"):
- **Vinil brilhante**: o material que vem no GLB (verniz/clearcoat).
- **Fosco**: mesmo material sem verniz e mais áspero.
- **Digital**: sombreado em faixas (toon), brilho de borda e contorno escuro, com cara de ilustração digital.

![Acabamentos](docs/acabamentos.png)

O GLB traz só o vinil; os outros dois são trocados em tempo real no app (veja `setFinish` em `previa/src/main.js`).

## Usar no three.js
```js
const gltf = await new GLTFLoader().loadAsync('nexus-avatar.glb');
const nexus = gltf.scene.getObjectByName('Nexus');
for (const o of nexus.children) {
  if (o.name.startsWith('chapeu_')) o.visible = o.name === 'chapeu_cowboy';
  if (o.name.startsWith('olhos_'))  o.visible = o.name === 'olhos_ciclope';
}
gltf.scene.traverse(o => { if (o.isMesh && o.material.name === 'corpo') o.material.color.set('#E3101B'); });
const mixer = new THREE.AnimationMixer(gltf.scene);
mixer.clipAction(gltf.animations.find(a => a.name === 'andar')).play();
```
Funciona igual em Unity, Godot, Unreal e Blender (importar glTF). Para mobile, dá para comprimir com `gltf-transform optimize` (Draco/meshopt).
