/**
 * AudioGraph — статическая топология цепочки AURA DSP.
 *
 *  sources → Input Gain ─┬─────────────────────────────── Bypass ──────────────┐
 *                        └→ [Enhancer] → [Equalizer] ─┬→ Direct (100% бас и панч) ─────────┐ │
 *                                        ├→ [Early Refl.] ─┐                  │ ▼
 *                                        └→ [Reverb] ──────┴→ Wet HP → [Stereo] → Wet ─→ Σ → [Virtualizer] → Processed ─→ Mixer
 *  Mixer → Limiter (brickwall AudioWorklet) → Master (volume) → Output
 *
 * Квадратные скобки — слоты: между «якорными» GainNode подключаются реальные
 * эффекты через setSlot(). Пока слот пуст: Equalizer и Stereo пропускают сигнал,
 * Early Reflections и Reverb не дают сигнала (ветка wet молчит).
 */
export type SlotName = 'enhancer' | 'equalizer' | 'earlyReflections' | 'reverb' | 'stereo' | 'virtualizer' | 'limiter'

export interface EffectSlot {
  input: AudioNode
  output: AudioNode
  /** Текущее подавление в дБ (≤ 0), если эффект его измеряет. */
  readonly reduction?: number
  dispose(): void
}

interface Anchors { inp: GainNode; out: GainNode }
const PASSTHROUGH: Record<SlotName, boolean> = { enhancer: true, equalizer: true, stereo: true, virtualizer: true, earlyReflections: false, reverb: false, limiter: false }
const SMOOTH = 0.01 // постоянная времени сглаживания параметров, с

export class AudioGraph {
  /** Сюда подключаются источники (Input Gain). */
  readonly input: GainNode
  /** Выход после лимитера и громкости — точка съёма для анализатора. */
  readonly output: GainNode

  private readonly nodes: AudioNode[] = []
  private readonly fadeNode: GainNode // общее затухание (таймер сна), отдельно от громкости пользователя
  private readonly bypass: GainNode
  private readonly processed: GainNode
  private readonly preSum: GainNode // сумма «прямой + реверберация» до виртуализатора
  private readonly procSum: GainNode // «прямой + реверберация» после виртуализатора, до компенсации и переключателя DSP (точка измерения громкости)
  private readonly comp: GainNode // компенсация громкости обработанного пути
  private readonly direct: GainNode
  private readonly wet: GainNode
  private readonly limiter: DynamicsCompressorNode // запасной лимитер; заменяется brickwall из AudioWorklet
  private readonly anchors: Record<SlotName, Anchors>
  private readonly slots: Record<SlotName, EffectSlot | null> = { enhancer: null, equalizer: null, earlyReflections: null, reverb: null, stereo: null, virtualizer: null, limiter: null }

  constructor(private readonly ctx: BaseAudioContext, init: { volume: number; dsp: boolean; inputGainDb: number; wetDry: number }) {
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; this.nodes.push(n); return n }
    this.input = g(Math.pow(10, init.inputGainDb / 20))
    this.bypass = g(init.dsp ? 0 : 1)
    this.processed = g(init.dsp ? 1 : 0)
    this.direct = g(); this.wet = g()
    this.preSum = g(); this.procSum = g(); this.comp = g()
    const mixer = g(), wetBus = g()
    this.output = g(init.volume)
    this.fadeNode = g()

    // ФВЧ влажного сигнала (защита от фазовых вычитаний и каши на суб-басах)
    const wetHp = ctx.createBiquadFilter()
    wetHp.type = 'highpass'
    wetHp.frequency.value = 100
    wetHp.Q.value = 0.707
    this.nodes.push(wetHp)

    // Запасной лимитер на штатном компрессоре: работает сразу и если AudioWorklet недоступен
    this.limiter = ctx.createDynamicsCompressor()
    this.limiter.threshold.value = -1.5
    this.limiter.knee.value = 0
    this.limiter.ratio.value = 20
    this.limiter.attack.value = 0.002
    this.limiter.release.value = 0.12
    this.nodes.push(this.limiter)

    const anchor = (): Anchors => ({ inp: g(), out: g() })
    this.anchors = { enhancer: anchor(), equalizer: anchor(), earlyReflections: anchor(), reverb: anchor(), stereo: anchor(), virtualizer: anchor(), limiter: anchor() }
    const a = this.anchors

    this.input.connect(this.bypass).connect(mixer)
    this.input.connect(a.enhancer.inp)
    a.enhancer.out.connect(a.equalizer.inp)
    // Прямой сигнал идёт чисто и без фазовых сдвигов напрямую в processed
    a.equalizer.out.connect(this.direct).connect(this.preSum)
    a.equalizer.out.connect(a.earlyReflections.inp)
    a.equalizer.out.connect(a.reverb.inp)
    a.earlyReflections.out.connect(wetBus)
    a.reverb.out.connect(wetBus)
    wetBus.connect(wetHp).connect(a.stereo.inp)
    a.stereo.out.connect(this.wet).connect(this.preSum)
    this.preSum.connect(a.virtualizer.inp)
    a.virtualizer.out.connect(this.procSum)
    this.procSum.connect(this.comp).connect(this.processed)
    this.processed.connect(mixer)
    mixer.connect(a.limiter.inp)
    a.limiter.inp.connect(this.limiter)
    this.limiter.connect(a.limiter.out)
    a.limiter.out.connect(this.output).connect(this.fadeNode).connect(ctx.destination)

    ;(Object.keys(a) as SlotName[]).forEach(n => { if (PASSTHROUGH[n]) a[n].inp.connect(a[n].out) })
    this.setWetDry(init.wetDry, true)
  }

  /** Подключает эффект в слот; null возвращает слот в состояние по умолчанию. */
  setSlot(name: SlotName, slot: EffectSlot | null): void {
    const { inp, out } = this.anchors[name]
    const old = this.slots[name]
    if (old) { safe(() => inp.disconnect(old.input)); safe(() => old.output.disconnect(out)); old.dispose() }
    else if (name === 'limiter') { safe(() => inp.disconnect(this.limiter)); safe(() => this.limiter.disconnect(out)) }
    else if (PASSTHROUGH[name]) safe(() => inp.disconnect(out))
    this.slots[name] = slot
    if (slot) { inp.connect(slot.input); slot.output.connect(out) }
    else if (name === 'limiter') { inp.connect(this.limiter); this.limiter.connect(out) }
    else if (PASSTHROUGH[name]) inp.connect(out)
  }

  /** DSP вкл/выкл: плавный кроссфейд между оригиналом и обработанным сигналом. */
  setDsp(on: boolean): void {
    const t = this.ctx.currentTime
    this.bypass.gain.setTargetAtTime(on ? 0 : 1, t, SMOOTH)
    this.processed.gain.setTargetAtTime(on ? 1 : 0, t, SMOOTH)
  }

  /**
   * Wet/Dry 0..1. Прямой сигнал держится на 100% до середины хода, чтобы бас и атака не проседали,
   * затем плавно уходит в ноль: на 100% слышен только обработанный (реверберационный) сигнал.
   */
  setWetDry(mix: number, immediate = false): void {
    const m = Math.min(Math.max(mix, 0), 1)
    const dry = m <= 0.5 ? 1 : Math.cos((m - 0.5) * Math.PI)
    const wet = Math.sin(m * Math.PI / 2)
    const t = this.ctx.currentTime
    if (immediate) {
      this.direct.gain.value = dry
      this.wet.gain.value = wet
      return
    }
    this.direct.gain.setTargetAtTime(dry, t, SMOOTH)
    this.wet.gain.setTargetAtTime(wet, t, SMOOTH)
  }

  /** Исходный сигнал (после входного усиления) — для измерения громкости. */
  get rawTap(): AudioNode { return this.input }
  /** Выход лимитера, до регулятора громкости и затухания: по нему меряется LUFS (не зависит от ползунка громкости). */
  get loudnessTap(): AudioNode { return this.anchors.limiter.out }
  /** Обработанный сигнал до компенсации — для измерения громкости. */
  get processedTap(): AudioNode { return this.procSum }

  /** Компенсация громкости обработанного пути, дБ (плавно или сразу — для офлайн-рендера). */
  setCompensationDb(db: number, immediate = false): void {
    const lin = Math.pow(10, db / 20)
    if (immediate) this.comp.gain.value = lin
    else this.comp.gain.setTargetAtTime(lin, this.ctx.currentTime, 0.4)
  }

  /**
   * Общее затухание перед выходом. К нулю — по кривой (1−t)², на слух ровнее линейной;
   * обратно к единице — линейно и быстро.
   */
  fadeMaster(target: number, seconds: number): void {
    const p = this.fadeNode.gain, t = this.ctx.currentTime
    const g0 = p.value
    p.cancelScheduledValues(t)
    if (seconds <= 0.01) { p.setValueAtTime(target, t); return }
    if (target < g0) {
      const c = new Float32Array(48)
      for (let i = 0; i < c.length; i++) { const s = i / (c.length - 1); c[i] = target + (g0 - target) * (1 - s) * (1 - s) }
      try { p.setValueCurveAtTime(c, t, seconds); return } catch { /* пересечение с другой автоматизацией — ниже линейный запасной вариант */ }
    }
    p.setValueAtTime(g0, t)
    p.linearRampToValueAtTime(target, t + seconds)
  }

  setInputGainDb(db: number): void {
    this.input.gain.setTargetAtTime(Math.pow(10, db / 20), this.ctx.currentTime, SMOOTH)
  }

  setVolume(v: number): void {
    this.output.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02)
  }

  /** Текущее подавление лимитера, дБ (≤ 0). */
  get limiterReduction(): number { return this.slots.limiter?.reduction ?? this.limiter.reduction }

  dispose(): void {
    ;(Object.keys(this.slots) as SlotName[]).forEach(n => { this.slots[n]?.dispose(); this.slots[n] = null })
    this.nodes.forEach(n => safe(() => n.disconnect()))
    this.nodes.length = 0
  }
}

function safe(fn: () => void): void { try { fn() } catch { /* уже отключено */ } }
