/** 极简补间引擎：所有 3D 动画都走同一个时钟，可暂停、可调速 */
export type Ease = (t: number) => number;
export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  outBounce: (t: number) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
} satisfies Record<string, Ease>;

interface Job { t: number; delay: number; dur: number; fn: (k: number) => void; ease: Ease; done: () => void; fixed: boolean }

export class Clock {
  /** 动画速度倍率（慢 0.75／中 1／快 1.6） */
  speed = 1;
  time = 0;
  private jobs: Job[] = [];

  get busy(): boolean { return this.jobs.length > 0; }

  /** dur、delay 单位秒；fixed 表示不受牌局速度影响 */
  run(dur: number, fn: (k: number) => void, e: Ease = ease.inOut, delay = 0, fixed = false): Promise<void> {
    return new Promise((done) => this.jobs.push({ t: 0, delay, dur: Math.max(dur, 1e-4), fn, ease: e, done, fixed }));
  }

  wait(sec: number, fixed = false): Promise<void> { return this.run(sec, () => {}, ease.linear, 0, fixed); }

  tick(dt: number): void {
    this.time += dt;
    const jobs = this.jobs;
    if (jobs.length === 0) return;
    this.jobs = [];
    const keep: Job[] = [];
    for (const j of jobs) {
      j.t += j.fixed ? dt : dt * this.speed;
      if (j.t < j.delay) { keep.push(j); continue; }
      const k = Math.min(1, (j.t - j.delay) / j.dur);
      j.fn(j.ease(k));
      if (k >= 1) j.done(); else keep.push(j);
    }
    // 回调里可能又加了新动画
    this.jobs = keep.concat(this.jobs);
  }

  /** 立即完成全部动画（跳过、悔棋、恢复牌局时用） */
  flush(): void {
    for (let guard = 0; this.jobs.length && guard < 50; guard++) {
      const jobs = this.jobs; this.jobs = [];
      for (const j of jobs) { j.fn(1); j.done(); }
    }
  }
}
