/**
 * Расчётная АЧХ 13-полосного эквалайзера: каскад peaking-фильтров (формулы RBJ, как в спецификации Web Audio).
 * Считается по коэффициентам, без AudioContext, поэтому одинаково работает в браузере и в Node-проверках.
 */
import { EQ_BANDS } from './params'

export const EQ_Q = 2.2 // совпадает с Equalizer.ts
export const RESPONSE_F_MIN = 20
export const RESPONSE_F_MAX = 20000

export interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** Коэффициенты peaking-фильтра (нормированные на a0). */
export function peakingCoeffs(freq: number, gainDb: number, q: number, fs: number): Biquad {
  const A = Math.pow(10, gainDb / 40)
  const w0 = (2 * Math.PI * freq) / fs
  const alpha = Math.sin(w0) / (2 * q)
  const cos = Math.cos(w0)
  const a0 = 1 + alpha / A
  return { b0: (1 + alpha * A) / a0, b1: (-2 * cos) / a0, b2: (1 - alpha * A) / a0, a1: (-2 * cos) / a0, a2: (1 - alpha / A) / a0 }
}

/** |H(e^jw)|² одного звена. */
export function biquadPower(c: Biquad, freq: number, fs: number): number {
  const w = (2 * Math.PI * freq) / fs
  const cw = Math.cos(w), c2w = Math.cos(2 * w), sw = Math.sin(w), s2w = Math.sin(2 * w)
  const nr = c.b0 + c.b1 * cw + c.b2 * c2w, ni = -(c.b1 * sw + c.b2 * s2w)
  const dr = 1 + c.a1 * cw + c.a2 * c2w, di = -(c.a1 * sw + c.a2 * s2w)
  return (nr * nr + ni * ni) / (dr * dr + di * di)
}

/** Суммарная АЧХ эквалайзера на заданных частотах, дБ. */
export function eqResponseDb(gains: readonly number[], freqs: readonly number[], fs = 48000): Float32Array {
  const filters = EQ_BANDS.map((f, i) => peakingCoeffs(f, gains[i] ?? 0, EQ_Q, fs))
  const out = new Float32Array(freqs.length)
  freqs.forEach((f, k) => {
    let p = 1
    for (const c of filters) p *= biquadPower(c, Math.min(f, fs / 2 - 1), fs)
    out[k] = 10 * Math.log10(p)
  })
  return out
}

/** Логарифмическая сетка частот от f0 до f1. */
export function logFreqs(n: number, f0 = RESPONSE_F_MIN, f1 = RESPONSE_F_MAX): number[] {
  return Array.from({ length: n }, (_, i) => f0 * Math.pow(f1 / f0, i / (n - 1)))
}

/** Позиция частоты на логарифмической оси 0…1. */
export const freqToX = (f: number, f0 = RESPONSE_F_MIN, f1 = RESPONSE_F_MAX): number => Math.log(f / f0) / Math.log(f1 / f0)
