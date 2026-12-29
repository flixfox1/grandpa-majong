import { App, tapGate } from './app.js';

declare const DEV: boolean;

const $ = (id: string) => document.getElementById(id)!;
void (async () => {
  const bar = $('bar'), load = $('load');
  try {
    const app = new App($('view') as HTMLCanvasElement, $('ui')); if (DEV) (window as unknown as { APP: App }).APP = app;
    await app.load((k) => { bar.style.transform = `scaleX(${k})`; });
    await app.begin(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    load.classList.add('out'); setTimeout(() => load.remove(), 700); tapGate(app, $('ui')); document.body.dataset.ready = '1';
  } catch (e) {
    console.error(e); load.classList.add('fail'); const p = load.querySelector('p')!; p.textContent = document.createElement('canvas').getContext('webgl2') ? '载入时出了点问题' : '这台平板的图形功能没有打开，请重新启动平板再试';
    const b = document.createElement('button'); b.className = 'btn big red'; b.textContent = '重新打开'; b.onclick = () => location.reload(); load.querySelector('.box')!.append(b); (window as unknown as { YueyunNative?: { ready(): void } }).YueyunNative?.ready();
  }
})();
