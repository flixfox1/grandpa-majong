import type { VoiceId } from '../game/config.js';
import type { SfxName } from '../three/presenter.js';
import { assetUrl } from '../three/assets.js';
import INDEX from './index.gen.json';

/**
 * 声音总台。每种语音、音效都是把许多小段 MP3 首尾相接成一个文件，
 * index.gen.json 记着每段的字节范围，用到哪段才解码哪段，平板不会一下子占很多内存。
 */
type Clip = [start: number, end: number, sec: number, text?: string, skip?: number];
const VOICE = INDEX.voice as unknown as Record<string, Record<string, Clip>>, SFX = INDEX.sfx as unknown as Record<string, Clip>;
/** 彩姐的开场白「哎呀，又見到你喇！」后面那半句，跳过前 2.5 秒单独用，好几位牌友共用这把嗓子也不会老讲同一句 */
{ const [a, b, sec] = VOICE.choi.greet; VOICE.choi.chat_4 = [a, b, sec - 2.5, '今日我手風好順，你小心啲呀！', 2.5]; }
export type Track = 'day' | 'rain' | 'night';
export type Amb = 'birds' | 'crickets' | 'drizzle' | 'rain' | 'heavy' | null;
export type UiSfx = 'click' | 'turn' | 'alert' | 'gift' | 'win' | 'lose' | 'count' | 'thunder1' | 'thunder2';

/** who 是谁在说（同一个人的新话会打断旧话，两个人用同一把嗓子就互不相干）；rate 音调；pan 左右 */
export interface Tone { who?: string; rate?: number; pan?: number }
const AMB_GAIN: Record<string, number> = { birds: 0.34, crickets: 0.3, drizzle: 0.42, rain: 0.6, heavy: 0.8 };
const vol = (n: number) => (n / 5) ** 1.6;

export class AudioBox {
  private readonly ctx: AudioContext | null;
  private readonly g: Record<'master' | 'voice' | 'music' | 'duck' | 'sfx' | 'amb', GainNode> | null = null;
  private readonly files = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly clips = new Map<string, Promise<AudioBuffer | null>>();
  private readonly speaking = new Map<string, { stop(): void }>();
  private talk = 0; private seqId = 0;
  private bgm: { el: HTMLAudioElement; g: GainNode; track: Track } | null = null; private wantTrack: Track | null = null;
  private ambNode: { src: AudioBufferSourceNode; g: GainNode; kind: Amb } | null = null; private wantAmb: Amb = null;
  private v = { voice: 4, music: 3, sfx: 4 }; private asleep = false;

  constructor() {
    const AC = window.AudioContext as typeof AudioContext | undefined; this.ctx = AC ? new AC({ latencyHint: 'interactive' }) : null; const c = this.ctx; if (!c) return;
    const mk = (to: AudioNode, k = 1) => { const n = c.createGain(); n.gain.value = k; n.connect(to); return n; };
    // 总线末端加一级限幅，几个声音叠在一起也不会刺耳
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 10; lim.ratio.value = 8; lim.attack.value = 0.004; lim.release.value = 0.16; lim.connect(c.destination);
    const master = mk(lim, 0.95), duck = mk(master); this.g = { master, duck, music: mk(duck), voice: mk(master, 1.15), sfx: mk(master), amb: mk(duck) };
  }
  get running(): boolean { return this.ctx?.state === 'running'; }
  /** 浏览器要求先有一次触摸才能出声；平板应用里通常已经在播 */
  async unlock(): Promise<boolean> { if (!this.ctx) return false; if (this.ctx.state !== 'running' && !this.asleep) await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 400))]).catch(() => {}); if (this.running) this.kick(); return this.running; }
  private kick(): void { if (this.bgm?.el.paused && !this.asleep) void this.bgm.el.play().catch(() => {}); }

  setVolumes(voice: number, music: number, sfx: number): void {
    this.v = { voice, music, sfx }; const g = this.g, c = this.ctx; if (!g || !c) return; const t = c.currentTime;
    g.voice.gain.setTargetAtTime(1.25 * vol(voice), t, 0.05); g.music.gain.setTargetAtTime(0.62 * vol(music), t, 0.08); g.sfx.gain.setTargetAtTime(0.95 * vol(sfx), t, 0.05); g.amb.gain.setTargetAtTime(0.75 * vol(sfx), t, 0.1);
    if (this.bgm) { if (music === 0) this.bgm.el.pause(); else this.kick(); }
  }

  // —— 载入 ——
  private file(path: string): Promise<ArrayBuffer | null> { let f = this.files.get(path); if (!f) { f = fetch(assetUrl(path)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null); this.files.set(path, f); void f.then((b) => { if (!b) this.files.delete(path); }); } return f; }
  private clip(path: string, c: Clip): Promise<AudioBuffer | null> {
    const key = `${path}#${c[0]}`; let p = this.clips.get(key); if (p) { this.clips.delete(key); this.clips.set(key, p); return p; }
    p = this.file(path).then((b) => (b && this.ctx ? this.ctx.decodeAudioData(b.slice(c[0], c[1])) : null)).catch(() => null); this.clips.set(key, p);
    if (this.clips.size > 180) { const old = this.clips.keys().next().value; if (old !== undefined) this.clips.delete(old); } return p;
  }
  async preload(): Promise<void> {
    await Promise.all([this.file('audio/narr.mp3'), ...Object.entries(SFX).map(([, c]) => this.clip('audio/sfx.mp3', c))]);
    void Promise.all((['fuk', 'choi', 'ming'] as const).map((v) => this.file(`audio/${v}.mp3`)));
  }

  // —— 音效 ——
  sfx(name: SfxName | UiSfx, pan = 0, gain = 1): void {
    const c = SFX[name], x = this.ctx, g = this.g; if (!c || !x || !g || !this.running || !this.v.sfx) return; const at = x.currentTime;
    void this.clip('audio/sfx.mp3', c).then((b) => { if (!b || x.currentTime - at > 0.35) return; const s = x.createBufferSource(), k = x.createGain(), p = x.createStereoPanner(); s.buffer = b; if (name === 'discard' || name === 'draw' || name === 'deal') s.playbackRate.value = 0.95 + Math.random() * 0.1; k.gain.value = gain; p.pan.value = pan * 0.8; s.connect(k).connect(p).connect(g.sfx); s.start(); });
  }
  has(voice: VoiceId, key: string): boolean { return !!VOICE[voice]?.[key]; }
  text(voice: VoiceId, key: string): string { return VOICE[voice]?.[key]?.[3] ?? ''; }
  /** 这句话原声有几秒 */
  length(voice: VoiceId, key: string): number { return VOICE[voice]?.[key]?.[2] ?? 0; }

  // —— 人声 ——
  get busy(): boolean { return this.talk > 0; }
  /** 说一句；同一个人的新话会打断旧话。返回时已经说完（或被打断） */
  async say(voice: VoiceId, key: string, gain = 1, { who = voice, rate = 1, pan = 0 }: Tone = {}): Promise<boolean> {
    const c = VOICE[voice]?.[key], x = this.ctx, g = this.g; if (!c || !x || !g || !this.running || !this.v.voice) return false; this.hush(who);
    let dead = false, src: AudioBufferSourceNode | null = null, end: (ok: boolean) => void = () => {}; const me = { stop: () => { dead = true; try { src?.stop(); } catch { /* 已停 */ } end(false); } }; this.speaking.set(who, me);
    const b = await this.clip(`audio/${voice}.mp3`, c); if (!b || dead) { if (this.speaking.get(who) === me) this.speaking.delete(who); return false; }
    return new Promise((res) => {
      this.duck(1); let done = false; end = (ok) => { if (done) return; done = true; if (this.speaking.get(who) === me) this.speaking.delete(who); this.duck(-1); res(ok); };
      const s = src = x.createBufferSource(), k = x.createGain(), p = x.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; k.gain.value = gain; p.pan.value = pan; s.connect(k).connect(p).connect(g.voice); s.onended = () => end(!dead); s.start(0, c[4] ?? 0); setTimeout(() => end(!dead), ((b.duration - (c[4] ?? 0)) / rate) * 1000 + 400);
    });
  }
  /** 旁白连着说几句；中途 hush('narr') 或另起一串就停 */
  async seq(keys: string[], gapMs = 90): Promise<boolean> { const id = ++this.seqId; for (const k of keys) { if (id !== this.seqId) return false; if (!(await this.say('narr', k)) && this.running && this.v.voice && this.has('narr', k)) return false; if (id !== this.seqId) return false; await new Promise((r) => setTimeout(r, gapMs)); } return true; }
  hush(who?: string): void { if (who) this.speaking.get(who)?.stop(); else { this.seqId++; for (const s of [...this.speaking.values()]) s.stop(); } }
  private duck(d: number): void { this.talk = Math.max(0, this.talk + d); const x = this.ctx, g = this.g; if (x && g) g.duck.gain.setTargetAtTime(this.talk ? 0.42 : 1, x.currentTime, this.talk ? 0.06 : 0.45); }

  // —— 背景音乐 ——
  music(track: Track): void { if (this.wantTrack === track) return; this.wantTrack = track; void this.swap(track); }
  private async swap(track: Track): Promise<void> {
    const x = this.ctx, g = this.g; if (!x || !g) return; const b = await this.file(`audio/bgm_${track}.mp3`); if (!b || this.wantTrack !== track) return;
    const el = new Audio(); el.loop = true; el.preload = 'auto'; el.src = URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })); const n = x.createGain(); n.gain.value = 0; x.createMediaElementSource(el).connect(n).connect(g.music);
    const old = this.bgm; this.bgm = { el, g: n, track }; n.gain.setTargetAtTime(1, x.currentTime + 0.3, old ? 1.2 : 0.4); this.files.delete(`audio/bgm_${track}.mp3`);
    if (old) { old.g.gain.setTargetAtTime(0, x.currentTime, 0.9); setTimeout(() => { old.el.pause(); URL.revokeObjectURL(old.el.src); old.el.removeAttribute('src'); }, 4500); }
    if (this.running && this.v.music && !this.asleep) void el.play().catch(() => {});
  }

  // —— 环境声：雨、鸟、虫 ——
  ambience(kind: Amb): void { if (this.wantAmb === kind) return; this.wantAmb = kind; void this.swapAmb(kind); }
  private async swapAmb(kind: Amb): Promise<void> {
    const x = this.ctx, g = this.g; if (!x || !g) return; const f = kind ? await this.file(`audio/amb_${kind}.mp3`) : null, b = f ? await x.decodeAudioData(f.slice(0)).catch(() => null) : null; if (this.wantAmb !== kind) return;
    const old = this.ambNode; this.ambNode = null; if (old) { old.g.gain.setTargetAtTime(0, x.currentTime, 1.1); old.src.stop(x.currentTime + 5); }
    if (!b || !kind) return; const s = x.createBufferSource(), n = x.createGain(); s.buffer = b; s.loop = true; s.loopStart = 0.06; s.loopEnd = Math.max(1, b.duration - 0.06); n.gain.value = 0; n.gain.setTargetAtTime(AMB_GAIN[kind], x.currentTime, 1.4); s.connect(n).connect(g.amb); s.start(0, 0.06); this.ambNode = { src: s, g: n, kind }; this.files.delete(`audio/amb_${kind}.mp3`);
  }
  thunder(delay: number, power: number): void { setTimeout(() => this.sfx(Math.random() < 0.5 ? 'thunder1' : 'thunder2', (Math.random() - 0.5) * 0.8, 0.55 + 0.45 * power), delay * 1000); }

  /** 切到后台：全部停声；回来再继续 */
  sleep(): void { this.asleep = true; this.hush(); this.bgm?.el.pause(); void this.ctx?.suspend().catch(() => {}); }
  wake(): void { this.asleep = false; void this.ctx?.resume().then(() => { if (this.v.music) this.kick(); }).catch(() => {}); }
}
