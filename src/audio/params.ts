import type { ParamSpec, ReverbParams } from '@/types'

export const PARAM_SPECS: ParamSpec[] = [
  { key: 'amount', label: 'Количество реверберации', min: 0, max: 100, step: 1, unit: '%', def: 40 },
  { key: 'decay', label: 'Время затухания', min: 0.2, max: 12, step: 0.1, unit: 'с', def: 2.4 },
  { key: 'preDelay', label: 'Пре-задержка', min: 0, max: 200, step: 1, unit: 'мс', def: 24 },
  { key: 'roomSize', label: 'Размер помещения', min: 0, max: 100, step: 1, unit: '%', def: 60 },
  { key: 'diffusion', label: 'Диффузия', min: 0, max: 100, step: 1, unit: '%', def: 70 },
  { key: 'damping', label: 'Демпфирование ВЧ', min: 0, max: 100, step: 1, unit: '%', def: 45 },
  { key: 'width', label: 'Стереобаза', min: 0, max: 200, step: 1, unit: '%', def: 100 },
  { key: 'earlyReflections', label: 'Ранние отражения', min: 0, max: 100, step: 1, unit: '%', def: 50 },
  { key: 'wetDry', label: 'Баланс эффекта (Wet/Dry)', min: 0, max: 100, step: 1, unit: '%', def: 35 }
]

export const DEFAULT_PARAMS = Object.fromEntries(PARAM_SPECS.map(p => [p.key, p.def])) as ReverbParams
export const EQ_MIN_DB = -12
export const EQ_MAX_DB = 12
export const EQ_BANDS = [50, 80, 125, 200, 315, 500, 800, 1250, 2000, 3150, 5000, 8000, 12500]
export const bandLabel = (f: number) => (f >= 1000 ? `${f / 1000} кГц` : `${f} Гц`)

export const EQ_BAND_DESCRIPTIONS: Record<number, { role: string; short: string }> = {
  50: { role: 'Суб-бас: самый глубокий низ, вибрация и сотрясение', short: 'Суб-бас' },
  80: { role: 'Плотный бас: фундамент бочки и бас-гитары', short: 'Бас' },
  125: { role: 'Верхний бас: теплота и вес ритм-секции', short: 'Верхн. бас' },
  200: { role: 'Низкая середина: основа вокала и тела гитар', short: 'Низк. сред.' },
  315: { role: 'Тело звука: плотность и гармоники инструментов', short: 'Плотность' },
  500: { role: 'Средний диапазон: разборчивость и объём', short: 'Середина' },
  800: { role: 'Верхняя середина: чёткость и присутствие голоса', short: 'Чёткость' },
  1250: { role: 'Атака: артикуляция и читаемость солирующих партий', short: 'Атака' },
  2000: { role: 'Присутствие: чёткость речи, разборчивость текста', short: 'Присутствие' },
  3150: { role: 'Ясность: щелчок рабочего барабана и перкуссии', short: 'Ясность' },
  5000: { role: 'Яркость: вокальные обертоны и звонкость', short: 'Яркость' },
  8000: { role: 'Воздух: блеск тарелок ударных и хай-хэта', short: 'Блеск' },
  12500: { role: 'Шелест и пространство: ультра-высокий воздух', short: 'Воздух' }
}
