/**
 * AudioEngine — единственный AudioContext приложения.
 * Источник → AudioGraph (Input Gain → EQ → ER → Reverb → Stereo → Wet/Dry → Limiter) → Output.
 */
import { AudioGraph } from './AudioGraph'
import { Limiter, loadLimiterWorklet } from './Limiter'
import { EarlyReflections } from './EarlyReflections'
import { StereoProcessor } from './StereoProcessor'
import { Equalizer } from './Equalizer'
import { AudioAnalyzer } from './AudioAnalyzer'
import { LoudnessMatcher } from './loudness'
import { ReverbProcessor, loadReverbWorklet } from './ReverbProcessor'
import { ConvolutionReverb } from './ConvolutionReverb'
import { Virtualizer } from './Virtualizer'
import { Enhancer } from './Enhancer'
import { getHallBuffer } from './halls'
import type { HallEntry, SpaceMode } from './irManifest'
import type { VirtMode } from './virtMath'
import { DEFAULT_PARAMS, EQ_BANDS } from './params'
import { renderProcessed } from './OfflineRender'
import { encodeWav } from './wav'
import { CROSSFADE_MAX, FADE_IN_CURVE, FADE_OUT_CURVE, MANUAL_CROSSFADE_MAX, crossfadeTrigger, scaleCurve } from '@/utils/crossfade'
import { SLEEP_OFF, sleepStep, type SleepMode, type SleepState } from '@/utils/sleep'
import type { ReverbParams } from '@/types'

const FADE = 0.015 // 15 мс: защита от щелчков при перемотке и смене трека
const FADE_IN = 0.25 // плавное начало при запуске воспроизведения
const FADE_OUT = 0.3 // плавное затухание при паузе
export const MIN_RATE = 0.5
export const MAX_RATE = 2
// Декодированный трек — это float32-PCM в памяти (≈ 23 МБ на минуту стерео при 48 кГц), поэтому кэш ограничен по объёму, а не по числу треков.
const CACHE_BUDGET = 400 * 1024 * 1024 // сколько держим в памяти (текущий + следующий)
const MAX_TRACK_BYTES = 720 * 1024 * 1024 // трек длиннее ≈ 30 минут стерео не декодируем: WebView не хватит памяти
const bufferBytes = (b: AudioBuffer): number => b.length * b.numberOfChannels * 4

/** Файл не удалось декодировать (формат не поддерживается или файл повреждён). */
export class DecodeError extends Error {
  constructor(message = 'Не удалось декодировать файл: формат не поддерживается или файл повреждён') { super(message) }
}

export class AudioEngine {
  private ctx: AudioContext | null = null
  private graph: AudioGraph | null = null
  private files = new Map<string, { arrayBuffer(): Promise<ArrayBuffer> }>()
  private durations = new Map<string, number>()
  private buffers = new Map<string, AudioBuffer>()
  private decoding = new Map<string, Promise<AudioBuffer>>()
  private playToken = 0
  private source: AudioBufferSourceNode | null = null
  private fade: GainNode | null = null
  private rate = 1
  private crossfade = 0
  private outgoing = new Set<{ src: AudioBufferSourceNode; fade: GainNode }>() // уходящие треки во время кроссфейда
  private watcher: ReturnType<typeof setInterval> | null = null
  private xfArmed: AudioBufferSourceNode | null = null // источник, для которого кроссфейд уже запрошен
  private sleep: SleepState = SLEEP_OFF
  private sleepFading = false
  private idleTicks = 0
  private currentId: string | null = null
  private offset = 0
  private startedAt = 0
  private playing = false
  private volume = 0.8
  private dsp = true
  private inputGainDb = 0
  private wetDry = 0.35
  private params: ReverbParams = DEFAULT_PARAMS
  private reverb: ReverbProcessor | null = null
  private conv: ConvolutionReverb | null = null
  private virt: Virtualizer | null = null
  private enh: Enhancer | null = null
  private enhProcess = 0
  private enhContour = 0
  private reverbReady = false // воркер FDN-реверберации загружен в текущем контексте
  private spaceMode: SpaceMode = 'algo'
  private hall: HallEntry | null = null
  private hallToken = 0
  private virtMode: VirtMode = 'off'
  private virtAmount = 0.6
  private er: EarlyReflections | null = null
  private stereo: StereoProcessor | null = null
  private eq: Equalizer | null = null
  private analyzer: AudioAnalyzer | null = null
  private matcher: LoudnessMatcher | null = null
  private loudnessMatch = true
  private eqGains: number[] = EQ_BANDS.map(() => 0)
  private dspInit: Promise<void> | null = null
  onEnded: (() => void) | null = null
  onError: ((msg: string) => void) | null = null
  /** Пора начинать кроссфейд к следующему треку (fadeSec — его длина). */
  onCrossfadeDue: ((fadeSec: number) => void) | null = null
  /** Таймер сна остановил воспроизведение. */
  onSleepStop: (() => void) | null = null

  /** Создаёт контекст при первом вызове. Вызывать только из пользовательского действия. */
  private ensureContext(): AudioContext {
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) throw new Error('Web Audio API не поддерживается этим браузером')
    const ctx = new Ctor({ latencyHint: 'playback' })
    this.matcher?.dispose()
    this.analyzer?.dispose()
    this.graph?.dispose()
    // граф со встроенным лимитером создаётся сразу: звук работает, даже если AudioWorklet недоступен
    this.graph = new AudioGraph(ctx, { volume: this.volume, dsp: this.dsp, inputGainDb: this.inputGainDb, wetDry: this.wetDry })
    this.analyzer = new AudioAnalyzer(ctx, this.graph.output)
    const graph = this.graph
    this.matcher = new LoudnessMatcher(ctx, graph.rawTap, graph.processedTap, db => graph.setCompensationDb(db))
    this.matcher.enabled = this.loudnessMatch
    this.matcher.start()
    this.reverb = null; this.conv = null; this.virt = null; this.enh = null; this.reverbReady = false; this.er = null; this.stereo = null; this.eq = null
    this.ctx = ctx
    this.dspInit = null
    this.watcher ??= setInterval(() => this.tick(), 200)
    return ctx
  }

  /** Анализатор выхода; null, пока не создан контекст (до первого действия пользователя). */
  getAnalyzer(): AudioAnalyzer | null { return this.analyzer }

  /** Граф доступен после первого действия пользователя (загрузка файла или Play). */
  getGraph(): AudioGraph | null { return this.graph }

  setDsp(on: boolean): void { this.dsp = on; this.graph?.setDsp(on) }
  setInputGainDb(db: number): void { this.inputGainDb = db; this.graph?.setInputGainDb(db) }
  setWetDry(mix: number): void { this.wetDry = mix; this.graph?.setWetDry(mix) }

  async resume(): Promise<void> {
    const ctx = this.ensureContext()
    if (ctx.state === 'suspended') await ctx.resume()
    await this.initDsp(ctx)
  }

  /** Подключает эффекты в граф (один раз на контекст). Каждый шаг независим: сбой воркера не отключает остальное. */
  private initDsp(ctx: AudioContext): Promise<void> {
    return (this.dspInit ??= (async () => {
      const graph = this.graph
      if (!graph || this.ctx !== ctx) return
      // эффекты на обычных узлах Web Audio — работают без AudioWorklet
      this.stereo = new StereoProcessor(ctx)
      graph.setSlot('stereo', this.stereo)
      this.enh = new Enhancer(ctx)
      graph.setSlot('enhancer', this.enh)
      this.enh.set(this.enhProcess, this.enhContour, true)
      this.eq = new Equalizer(ctx)
      graph.setSlot('equalizer', this.eq)
      this.eq.setGains(this.eqGains)
      this.er = new EarlyReflections(ctx)
      graph.setSlot('earlyReflections', this.er)
      this.virt = new Virtualizer(ctx)
      graph.setSlot('virtualizer', this.virt)
      this.virt.set(this.virtMode, this.virtAmount, true)
      this.applyParams()
      if (!ctx.audioWorklet) {
        this.applySpace()
        if (this.spaceMode === 'algo') this.onError?.('Алгоритмическая реверберация недоступна: AudioWorklet работает только на localhost или по https. Переключитесь на «Свёртку» в Студии — она работает без него.')
        return
      }
      try {
        await loadLimiterWorklet(ctx)
        if (this.graph === graph) graph.setSlot('limiter', new Limiter(ctx))
      } catch (e) { console.warn('AURA DSP: brickwall-лимитер недоступен, используется компрессор', e) }
      try {
        await loadReverbWorklet(ctx)
        if (this.graph !== graph || this.ctx !== ctx) return
        this.reverbReady = true
        this.applySpace()
      } catch (e) {
        console.error('AURA DSP: не удалось загрузить реверберацию', e)
        this.applySpace()
        if (this.spaceMode === 'algo') this.onError?.('Алгоритмическая реверберация недоступна: не удалось загрузить AudioWorklet. Попробуйте режим «Свёртка».')
      }
    })())
  }

  /** Выравнивание громкости обработанного сигнала с оригиналом (честное сравнение DSP вкл/выкл). */
  setLoudnessMatch(on: boolean): void { this.loudnessMatch = on; if (this.matcher) this.matcher.enabled = on }
  getCompensationDb(): number { return this.matcher?.currentDb ?? 0 }

  setEqGains(gains: number[]): void { this.eqGains = gains; this.eq?.setGains(gains) }

  setReverbParams(p: ReverbParams): void { this.params = p; this.applyParams() }

  /** Режим пространства: алгоритмический (FDN) или свёртка с залом. */
  setSpaceMode(m: SpaceMode): void { this.spaceMode = m; this.applySpace() }
  /** Зал для свёртки; null — без изменений (каталог ещё не прочитан). */
  setHall(h: HallEntry | null): void { this.hall = h; if (h) void this.loadHall() }
  /** Виртуализация для наушников: режим и сила 0…1. */
  /** BBE-подобный блок: process и contour — 0…1. */
  setEnhancer(process: number, contour: number): void { this.enhProcess = process; this.enhContour = contour; this.enh?.set(process, contour) }
  setVirtualizer(mode: VirtMode, amount: number): void { this.virtMode = mode; this.virtAmount = amount; this.virt?.set(mode, amount) }

  /** Ставит в слот реверберации нужный движок. Слот при замене уничтожается, поэтому узлы создаются заново. */
  private applySpace(): void {
    const ctx = this.ctx, graph = this.graph
    if (!ctx || !graph) return
    if (this.spaceMode === 'conv') {
      if (!this.conv) { this.reverb = null; this.conv = new ConvolutionReverb(ctx); graph.setSlot('reverb', this.conv) }
      this.applyParams()
      void this.loadHall()
    } else if (this.reverbReady) {
      if (!this.reverb) { this.conv = null; this.reverb = new ReverbProcessor(ctx); graph.setSlot('reverb', this.reverb) }
      this.applyParams()
    } else if (this.conv) { this.conv = null; graph.setSlot('reverb', null) }
  }

  private async loadHall(): Promise<void> {
    const ctx = this.ctx, conv = this.conv, hall = this.hall
    if (!ctx || !conv || !hall) return
    const my = ++this.hallToken
    try {
      const buf = await getHallBuffer(ctx, hall)
      if (my === this.hallToken && this.conv === conv) conv.setBuffer(buf)
    } catch (e) {
      console.warn('AURA DSP: зал не загружен', e)
      if (my === this.hallToken) this.onError?.(`Не удалось загрузить зал «${hall.name}»: ${e instanceof Error ? e.message : 'ошибка'}`)
    }
  }

  private applyParams(): void {
    this.reverb?.setParams(this.params)
    this.conv?.setParams(this.params)
    this.er?.setParams(this.params)
    this.stereo?.setParams(this.params)
    this.setWetDry(this.params.wetDry / 100)
  }

  /** Запоминает файл трека. Декодирование ленивое — при воспроизведении (экономит память). */
  register(id: string, file: { arrayBuffer(): Promise<ArrayBuffer> }, duration?: number | null): void {
    this.files.set(id, file)
    if (duration && duration > 0) this.durations.set(id, duration)
  }

  setDuration(id: string, duration: number): void { if (duration > 0) this.durations.set(id, duration) }

  /** Создаёт контекст и запускает загрузку DSP. Вызывать из действия пользователя. */
  init(): void {
    try { void this.initDsp(this.ensureContext()) } catch (e) { this.onError?.(e instanceof Error ? e.message : 'Ошибка аудио') }
  }

  private prepare(id: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(id)
    if (cached) return Promise.resolve(cached)
    const pending = this.decoding.get(id)
    if (pending) return pending
    const p = this.decode(id).finally(() => { this.decoding.delete(id) })
    this.decoding.set(id, p)
    return p
  }

  private async decode(id: string): Promise<AudioBuffer> {
    const file = this.files.get(id)
    if (!file) throw new Error('Трек удалён')
    const ctx = this.ensureContext()
    const known = this.durations.get(id)
    if (known && known * ctx.sampleRate * 2 * 4 > MAX_TRACK_BYTES) throw new DecodeError('Трек слишком длинный для обработки (больше 30 минут). Для длинных записей нужен режим без DSP.')
    let data: ArrayBuffer
    try { data = await file.arrayBuffer() } catch { throw new DecodeError('Не удалось прочитать файл: он удалён или к нему нет доступа') }
    let buffer: AudioBuffer
    try { buffer = await ctx.decodeAudioData(data) } catch { throw new DecodeError() }
    if (!this.files.has(id)) throw new Error('Трек удалён')
    this.buffers.set(id, buffer)
    this.durations.set(id, buffer.duration)
    this.trimCache(id)
    return buffer
  }

  /** Выбрасывает из кэша самые старые треки, пока объём не уложится в бюджет (текущий и keep остаются). */
  private trimCache(keep: string): void {
    let total = 0
    for (const b of this.buffers.values()) total += bufferBytes(b)
    for (const [key, b] of this.buffers) {
      if (total <= CACHE_BUDGET) break
      if (key === keep || key === this.currentId) continue
      this.buffers.delete(key); total -= bufferBytes(b)
    }
  }

  /** Заранее декодирует трек (следующий в списке), чтобы переход был без паузы. Если память не позволяет — декодирование будет при переходе. */
  preload(id: string): void {
    if (!this.ctx || this.buffers.has(id)) return
    const d = this.durations.get(id)
    let used = 0
    for (const b of this.buffers.values()) used += bufferBytes(b)
    if (d && used + d * this.ctx.sampleRate * 2 * 4 > CACHE_BUDGET * 1.25) return
    this.prepare(id).catch(() => { /* ошибка проявится при воспроизведении */ })
  }

  unload(id: string): void {
    if (this.currentId === id) {
      this.playToken++
      this.stopSource()
      this.currentId = null; this.offset = 0; this.playing = false
    }
    this.files.delete(id); this.durations.delete(id); this.buffers.delete(id); this.decoding.delete(id)
  }

  async play(id?: string, from?: number, opts?: { fadeSec?: number }): Promise<void> {
    const token = ++this.playToken
    await this.resume()
    if (token !== this.playToken) return
    const target = id ?? this.currentId
    if (!target) throw new Error('Трек не выбран')
    // кроссфейд: старый трек продолжает играть, пока декодируется новый
    if (this.playing && this.crossfade > 0 && (from ?? 0) === 0 && (target !== this.currentId || opts?.fadeSec !== undefined)) {
      const next = await this.prepare(target)
      if (token !== this.playToken) return
      if (this.playing) {
        this.crossfadeTo(target, next, opts?.fadeSec ?? Math.min(this.crossfade, MANUAL_CROSSFADE_MAX))
        return
      }
    }
    if (target !== this.currentId) {
      this.stopSource()
      this.playing = false; this.currentId = target; this.offset = 0
    }
    if (from !== undefined) this.offset = from
    const buffer = await this.prepare(target)
    if (token !== this.playToken) return // пока декодировали, пользователь нажал паузу или выбрал другой трек
    const restart = this.playing // перезапуск с новой позиции без паузы — без заметного нарастания
    if (this.playing) {
      if (from === undefined) return
      this.stopSource()
    }
    if (this.offset >= buffer.duration) this.offset = 0
    this.startSource(buffer, restart ? FADE : FADE_IN)
    this.playing = true
  }

  pause(): void {
    this.playToken++ // отменяет ожидающий play()
    if (!this.playing) return
    this.offset = this.getPosition()
    this.stopSource(FADE_OUT)
    this.playing = false
  }

  /** Выбирает трек без воспроизведения, позиция 0. */
  cue(id: string | null): void {
    this.playToken++
    this.stopSource()
    this.playing = false; this.offset = 0; this.currentId = id
  }

  seek(t: number): void {
    const d = this.getDuration()
    const pos = Math.min(Math.max(t, 0), d)
    if (this.playing) {
      const buffer = this.currentId ? this.buffers.get(this.currentId) : undefined
      this.stopSource()
      this.offset = pos
      if (buffer) this.startSource(buffer)
    } else this.offset = pos
  }

  setVolume(v: number): void {
    this.volume = Math.min(Math.max(v, 0), 1)
    this.graph?.setVolume(this.volume)
  }

  getPosition(): number {
    if (!this.playing || !this.ctx) return this.offset
    return Math.min(this.offset + (this.ctx.currentTime - this.startedAt) * this.rate, this.getDuration())
  }

  getDuration(): number {
    return (this.currentId && (this.durations.get(this.currentId) ?? this.buffers.get(this.currentId)?.duration)) || 0
  }

  get isPlaying(): boolean { return this.playing }

  private startSource(buffer: AudioBuffer, fadeIn = FADE, curve = false): void {
    if (!this.ctx || !this.graph) return
    const src = this.ctx.createBufferSource()
    const fade = this.ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = this.rate
    const now = this.ctx.currentTime
    if (curve && fadeIn > 0.05) {
      fade.gain.value = 0
      try { fade.gain.setValueCurveAtTime(FADE_IN_CURVE, now, fadeIn) } catch { fade.gain.setValueAtTime(0, now); fade.gain.linearRampToValueAtTime(1, now + fadeIn) }
    } else {
      fade.gain.setValueAtTime(0, now)
      fade.gain.linearRampToValueAtTime(1, now + fadeIn)
    }
    src.connect(fade).connect(this.graph.input)
    src.onended = () => {
      if (this.source !== src) return // остановлен вручную или заменён кроссфейдом
      src.disconnect(); fade.disconnect()
      this.source = null; this.fade = null
      this.playing = false; this.offset = 0
      if (this.sleep.mode === 'track') { // таймер сна «до конца трека»
        this.sleep = SLEEP_OFF
        this.onSleepStop?.()
        setTimeout(() => { this.sleepFading = false; this.graph?.fadeMaster(1, 0.05) }, 100)
        return
      }
      this.onEnded?.()
    }
    this.startedAt = now
    src.start(0, this.offset)
    this.source = src; this.fade = fade
  }

  /** Плавный переход: текущий трек затухает по cos, новый нарастает по sin (равная мощность). */
  private crossfadeTo(target: string, buffer: AudioBuffer, fadeSec: number): void {
    const ctx = this.ctx
    if (!ctx || !this.graph) return
    const old = this.source && this.fade ? { src: this.source, fade: this.fade } : null
    const remaining = old ? Math.max(0, this.getDuration() - this.getPosition()) / this.rate : fadeSec
    const d = Math.max(FADE, Math.min(fadeSec, remaining))
    if (old) {
      this.source = null; this.fade = null
      const g = old.fade.gain, now = ctx.currentTime
      const g0 = g.value
      g.cancelScheduledValues(now)
      try { g.setValueCurveAtTime(scaleCurve(FADE_OUT_CURVE, g0), now, d) } catch { g.setValueAtTime(g0, now); g.linearRampToValueAtTime(0, now + d) }
      this.outgoing.add(old)
      old.src.onended = () => { try { old.src.disconnect(); old.fade.disconnect() } catch { /* уже отключено */ } this.outgoing.delete(old) }
      try { old.src.stop(now + d + 0.05) } catch { /* уже остановлен */ }
    }
    this.currentId = target; this.offset = 0
    this.startSource(buffer, d, true)
    this.playing = true
  }

  private stopSource(fadeOut = FADE): void {
    const ctx = this.ctx
    if (ctx) {
      const now = ctx.currentTime
      for (const o of this.outgoing) { // пауза/перемотка во время кроссфейда гасит и уходящий трек
        try {
          o.fade.gain.cancelScheduledValues(now)
          o.fade.gain.setValueAtTime(o.fade.gain.value, now)
          o.fade.gain.linearRampToValueAtTime(0, now + fadeOut)
          o.src.stop(now + fadeOut + 0.005)
        } catch { try { o.src.disconnect() } catch { /* уже отключено */ } }
      }
    }
    const src = this.source, fade = this.fade
    if (!src || !fade || !ctx) return
    this.source = null; this.fade = null
    const now = ctx.currentTime
    fade.gain.cancelScheduledValues(now)
    fade.gain.setValueAtTime(fade.gain.value, now)
    fade.gain.linearRampToValueAtTime(0, now + fadeOut)
    src.onended = () => { src.disconnect(); fade.disconnect() }
    try { src.stop(now + fadeOut + 0.005) } catch { /* уже остановлен */ }
  }

  // ---------- скорость, кроссфейд ----------

  /** Скорость 0.5–2×. Меняет и высоту тона (как у пластинки): воспроизведение идёт через playbackRate. */
  setRate(r: number): void {
    const v = Math.min(Math.max(Number.isFinite(r) ? r : 1, MIN_RATE), MAX_RATE)
    if (this.playing && this.ctx) { this.offset = this.getPosition(); this.startedAt = this.ctx.currentTime } // позиция не прыгает
    this.rate = v
    if (this.source) this.source.playbackRate.value = v
  }
  getRate(): number { return this.rate }

  setCrossfade(sec: number): void { this.crossfade = Math.min(Math.max(Number.isFinite(sec) ? sec : 0, 0), CROSSFADE_MAX) }
  getCrossfade(): number { return this.crossfade }

  // ---------- таймер сна ----------

  /** 'time' — через minutes минут (последние 20 с затухание), 'track' — после текущего трека, 'off' — отмена. */
  setSleepTimer(mode: SleepMode, minutes = 0): void {
    this.cancelSleepFade()
    this.sleep = mode === 'time' && minutes > 0 ? { mode, endsAt: Date.now() + minutes * 60000 } : mode === 'track' ? { mode, endsAt: 0 } : SLEEP_OFF
  }

  getSleep(): { mode: SleepMode; remaining: number } {
    const st = sleepStep(this.sleep, Date.now(), this.trackRemaining())
    return { mode: this.sleep.mode, remaining: st.remaining }
  }

  private trackRemaining(): number { return Math.max(0, this.getDuration() - this.getPosition()) / this.rate }

  private cancelSleepFade(): void {
    if (!this.sleepFading) return
    this.sleepFading = false
    this.graph?.fadeMaster(1, 0.4)
  }

  private tick(): void {
    if (!this.ctx) return
    // кроссфейд к следующему треку
    if (this.playing && this.source && this.crossfade > 0 && this.sleep.mode !== 'track' && this.xfArmed !== this.source && this.onCrossfadeDue) {
      const f = crossfadeTrigger(this.getPosition(), this.getDuration(), this.rate, this.crossfade)
      if (f > 0) { this.xfArmed = this.source; this.onCrossfadeDue(f) }
    }
    // таймер сна
    if (this.sleep.mode === 'off') return
    this.idleTicks = this.playing ? 0 : this.idleTicks + 1
    const st = sleepStep(this.sleep, Date.now(), this.trackRemaining())
    if (this.playing && st.inFade && !this.sleepFading && this.graph) { this.sleepFading = true; this.graph.fadeMaster(0, Math.max(st.remaining, 0.2)) }
    else if (!this.playing && this.sleepFading && this.idleTicks >= 3) this.cancelSleepFade() // пользователь поставил паузу посреди затухания
    if (st.done) {
      const was = this.playing
      this.sleep = SLEEP_OFF
      if (was) { this.pause(); this.onSleepStop?.() }
      setTimeout(() => { this.sleepFading = false; this.graph?.fadeMaster(1, 0.05) }, 450)
    }
  }

  // ---------- экспорт ----------

  /** Рендерит трек со всеми текущими настройками (зал, эквалайзер, лимитер) в WAV 16 бит. */
  async exportProcessed(id: string, onProgress?: (p: number) => void): Promise<{ blob: Blob; warnings: string[] }> {
    const buffer = await this.prepare(id)
    const res = await renderProcessed({
      buffer, dsp: this.dsp, params: this.params, eq: this.eqGains, inputGainDb: this.inputGainDb,
      spaceMode: this.spaceMode, hall: this.hall, virtMode: this.virtMode, virtAmount: this.virtAmount, enhProcess: this.enhProcess, enhContour: this.enhContour,
      compensationDb: this.dsp && this.loudnessMatch ? this.getCompensationDb() : 0, onProgress
    })
    return { blob: encodeWav(res.channels, res.sampleRate, 16), warnings: res.warnings }
  }

  async dispose(): Promise<void> {
    if (this.watcher) { clearInterval(this.watcher); this.watcher = null }
    this.stopSource()
    this.outgoing.clear()
    this.buffers.clear(); this.files.clear(); this.durations.clear(); this.decoding.clear()
    if (this.ctx && this.ctx.state !== 'closed') await this.ctx.close()
    this.matcher?.dispose(); this.matcher = null
    this.analyzer?.dispose(); this.analyzer = null
    this.graph?.dispose(); this.graph = null
    this.reverb = null; this.conv = null; this.virt = null; this.enh = null; this.reverbReady = false; this.er = null; this.stereo = null; this.eq = null; this.dspInit = null
    this.ctx = null
  }
}

let instance: AudioEngine | null = null
export const getEngine = (): AudioEngine => (instance ??= new AudioEngine())
