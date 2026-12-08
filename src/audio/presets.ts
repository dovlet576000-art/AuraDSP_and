import type { ReverbParams } from '@/types'

// Значения-заготовки; на этапе 6 подключаются к PresetManager с плавной интерполяцией.
export const PRESETS: { name: string; params: ReverbParams }[] = [
  { name: 'Studio', params: { amount: 15, decay: 0.6, preDelay: 4, roomSize: 20, diffusion: 60, damping: 60, width: 100, earlyReflections: 30, wetDry: 15 } },
  { name: 'Small Room', params: { amount: 30, decay: 0.9, preDelay: 8, roomSize: 30, diffusion: 65, damping: 55, width: 100, earlyReflections: 55, wetDry: 25 } },
  { name: 'Club', params: { amount: 38, decay: 1.4, preDelay: 12, roomSize: 45, diffusion: 55, damping: 70, width: 120, earlyReflections: 45, wetDry: 30 } },
  { name: 'Concert Hall Small', params: { amount: 45, decay: 1.8, preDelay: 18, roomSize: 55, diffusion: 75, damping: 45, width: 115, earlyReflections: 55, wetDry: 33 } },
  { name: 'Concert Hall Medium', params: { amount: 50, decay: 2.4, preDelay: 24, roomSize: 68, diffusion: 78, damping: 42, width: 120, earlyReflections: 55, wetDry: 36 } },
  { name: 'Concert Hall Grand', params: { amount: 58, decay: 3.2, preDelay: 32, roomSize: 85, diffusion: 82, damping: 38, width: 130, earlyReflections: 60, wetDry: 40 } },
  { name: 'Concert Hall Live', params: { amount: 48, decay: 2.1, preDelay: 20, roomSize: 72, diffusion: 70, damping: 50, width: 140, earlyReflections: 70, wetDry: 42 } },
  { name: 'Cathedral', params: { amount: 70, decay: 7.5, preDelay: 45, roomSize: 100, diffusion: 90, damping: 30, width: 150, earlyReflections: 40, wetDry: 50 } }
]

export interface EqPreset {
  id: string
  name: string
  desc: string
  matchingPresets?: string[]
  gains: number[]
}

/** Готовые шаблоны эквалайзера (13 полос: 50..12500 Гц), адаптированные под пресеты пространственного звука с сохранением мощного баса */
export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat (Сброс)',
    desc: 'Линейная АЧХ: исходное звучание без частотной коррекции',
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  },
  {
    id: 'studio',
    name: 'Студия (Studio)',
    desc: 'Точный студийный мониторинг: собранный плотный бас и кристальный прозрачный верх',
    matchingPresets: ['Studio'],
    gains: [1.0, 1.5, 1.0, 0.5, 0, 0, 0.5, 1.0, 1.0, 1.0, 1.5, 2.0, 2.0]
  },
  {
    id: 'small-room',
    name: 'Малая комната (Small Room)',
    desc: 'Упругий панчевый бас, плотное тело инструментов и разборчивый вокал',
    matchingPresets: ['Small Room'],
    gains: [2.0, 2.5, 1.5, 0.5, 0, 0, 1.0, 1.5, 2.0, 1.5, 1.0, 1.0, 0.5]
  },
  {
    id: 'club',
    name: 'Клуб / Бас (Club)',
    desc: 'Максимальный саб-бас и ударная бочка: сотрясающий низ и искрящийся верх',
    matchingPresets: ['Club'],
    gains: [5.0, 5.5, 3.5, 1.5, 0, -1.0, 0, 1.0, 2.0, 3.0, 3.5, 4.0, 4.5]
  },
  {
    id: 'concert-hall',
    name: 'Концертный зал (Concert Hall)',
    desc: 'Глубокий объём зала: бархатное тепло струнных басов и парящий воздушный купол',
    matchingPresets: ['Concert Hall Small', 'Concert Hall Medium'],
    gains: [2.5, 3.0, 2.0, 1.0, 0.5, 0, 0, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5]
  },
  {
    id: 'grand-hall',
    name: 'Гранд-холл (Grand Hall)',
    desc: 'Монументальный масштаб: глубочайший фундаментный низ и шелковистые ВЧ без резкости',
    matchingPresets: ['Concert Hall Grand'],
    gains: [3.5, 4.0, 2.5, 1.5, 0.5, 0, 0, 0.5, 1.0, 1.5, 2.0, 3.0, 4.0]
  },
  {
    id: 'live',
    name: 'Живая сцена (Live Stage)',
    desc: 'Концертный драйв: упругий бас, динамичная атака ударных и выразительный вокал',
    matchingPresets: ['Concert Hall Live'],
    gains: [3.0, 3.5, 2.0, 1.0, 0, 0.5, 1.5, 2.5, 3.0, 2.5, 2.0, 2.0, 2.5]
  },
  {
    id: 'cathedral',
    name: 'Собор (Cathedral Air)',
    desc: 'Органно-величественный глубокий бас с парящим шёлковым воздухом под длинный шлейф',
    matchingPresets: ['Cathedral'],
    gains: [3.0, 3.0, 2.0, 1.0, 0, 0, 0, 0.5, 1.0, 2.0, 3.0, 4.0, 4.5]
  }
]
