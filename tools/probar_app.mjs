// Prueba la app compilada de punta a punta: Chrome recibe un vídeo simulado como si
// fuera la cámara y se comparan las etiquetas con las cartas correctas.
//   npm run build && npx vite preview --port 4173   (en otra ventana)
//   node tools/probar_app.mjs [vídeo...]            (sin nombres, todos)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const URL_APP = process.env.URL_APP ?? 'http://localhost:4173/poketasador/';
const DIR = join(import.meta.dirname, 'cache', 'videos');
const SEG = Number(process.env.SEG ?? 9);
const nombres = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const total = { cartas: 0, seguras: 0, cartaBien: 0, idiomaBien: 0, conCarta: 0, conCartaBien: 0, ajenas: 0, ajenasAceptadas: 0, gemelas: 0, gemelasBien: 0, verdes: 0, verdesMal: 0 };

for (const nombre of nombres) {
  const real = JSON.parse(readFileSync(join(DIR, `${nombre}.json`), 'utf-8'));
  const navegador = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${join(DIR, `${nombre}.mjpeg`)}`],
  });
  const ctx = await navegador.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, permissions: ['camera'], serviceWorkers: 'block' });
  const pag = await ctx.newPage();
  // Un iPhone en vertical da el vídeo ya girado (1080×1920); la cámara falsa de Chrome
  // no gira nada y lo recortaría, así que aquí se piden las medidas en vertical.
  await pag.addInitScript(() => {
    const pedir = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = () => pedir({ video: { width: 1080, height: 1920 } });
  });
  const errores = [];
  pag.on('pageerror', (e) => errores.push(e.message));
  pag.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await pag.goto(`${URL_APP}#/en-vivo`);
  await pag.waitForSelector('.live-label', { timeout: 60000 }).catch(() => {});
  const t0 = Date.now();
  let todas = null, primera = null;
  let L = [];
  while (Date.now() - t0 < SEG * 1000) {
    L = await pag.$$eval('.live-label', (es) => es.map((e) => {
      const r = e.getBoundingClientRect();
      return { texto: e.textContent, carta: e.dataset.carta, idioma: e.dataset.idioma, estado: e.dataset.estado, posibles: (e.dataset.posibles ?? '').split(' ').filter(Boolean), clase: e.className, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }));
    const n = L.filter((e) => e.estado === 'segura').length;
    if (n && primera === null) primera = Date.now() - t0;
    if (todas === null && n >= real.cartas.length) todas = Date.now() - t0;
    await pag.waitForTimeout(100);
  }
  // Las etiquetas se ordenan por filas y se emparejan con las casillas de la hoja.
  const orden = [...L].sort((a, b) => a.y - b.y);
  const filas = [];
  for (let i = 0; i < real.filas; i++) filas.push(...orden.slice(i * real.columnas, (i + 1) * real.columnas).sort((a, b) => a.x - b.x));
  const casan = L.length === real.cartas.length;
  const fallos = [];
  if (real.ajenas) {
    total.ajenas += L.length;
    const mal = L.filter((e) => e.carta);
    total.ajenasAceptadas += mal.length;
    mal.forEach((e) => fallos.push(`ajena aceptada como ${e.carta}`));
  } else {
    total.cartas += real.cartas.length;
    (casan ? filas : L).forEach((e, i) => {
      const r = casan ? real.cartas[i] : real.cartas.find((x) => x.carta === e.carta);
      if (/\bgood\b/.test(e.clase)) {
        total.verdes++;
        if (r?.carta !== e.carta) total.verdesMal++;
      }
      if (e.estado === 'reimpresion') {
        total.gemelas++;
        const bien = e.posibles.includes(r?.carta);
        if (bien) total.gemelasBien++;
        return fallos.push(`${bien ? '' : 'MAL '}${r?.carta} ${r?.idioma} → mismo dibujo en ${e.posibles.join(', ')} · ${e.texto}`);
      }
      if (!e.carta) return fallos.push(`${r?.carta ?? '-'} ${r?.idioma ?? ''} → ${e.texto}`);
      total.conCarta++;
      if (r?.carta === e.carta) total.conCartaBien++;
      if (e.estado === 'segura') {
        total.seguras++;
        if (r?.carta === e.carta) {
          total.cartaBien++;
          if (r.idioma === e.idioma) total.idiomaBien++;
        }
      }
      if (r?.carta !== e.carta || (e.idioma && r.idioma !== e.idioma)) fallos.push(`MAL ${r?.carta} ${r?.idioma} → ${e.carta} ${e.idioma}`);
      else if (!e.idioma) fallos.push(`${r.carta} ${r.idioma} → ${e.texto}`);
    });
  }
  await pag.getByRole('button', { name: 'Prueba' }).click();
  await pag.waitForTimeout(600);
  const stats = await pag.$$eval('.live-stats div', (d) => d.map((x) => x.children[1].textContent));
  console.log(`${nombre}: ${L.length}/${real.cartas.length} etiquetas, ${L.filter((e) => e.estado === 'segura').length} seguras | primera ${primera} ms, todas ${todas ?? '—'} ms | análisis/s ${stats[5]}, buscar/leer ${stats[6]}, ${stats[7]}`);
  fallos.forEach((f) => console.log(`    ${f}`));
  [...new Set(errores)].slice(0, 4).forEach((e) => console.log(`    ERROR ${e}`));
  if (process.env.FOTO) {
    await pag.getByRole('button', { name: 'Cerrar' }).click();
    await pag.screenshot({ path: join(DIR, `app-${nombre}.png`) });
  }
  await navegador.close();
}
const pc = (a, b) => (b ? `${a}/${b} = ${((100 * a) / b).toFixed(1)} %` : '—');
console.log(`TOTAL cartas ${total.cartas} | seguras ${pc(total.seguras, total.cartas)} | carta correcta en seguras ${pc(total.cartaBien, total.seguras)} | idioma correcto en seguras ${pc(total.idiomaBien, total.cartaBien)} | carta reconocida (con o sin idioma) ${pc(total.conCartaBien, total.cartas)} | mismo dibujo, con la suya entre las opciones ${pc(total.gemelasBien, total.gemelas)} | verdes equivocadas ${total.verdesMal}/${total.verdes} | ajenas aceptadas ${pc(total.ajenasAceptadas, total.ajenas)}`);
