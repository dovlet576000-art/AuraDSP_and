/** Математика 3D-карусели (кольцо из N карточек). Углы в градусах. */
export const normalizeAngle = (a: number): number => (((a + 540) % 360) + 360) % 360 - 180

/** Какая карточка сейчас спереди при повороте кольца rot. */
export const frontIndex = (rot: number, n: number): number => ((Math.round(-rot / (360 / n)) % n) + n) % n

/** Ближайшее «устойчивое» положение с учётом инерции (velocity — доворот в градусах). */
export const snapTarget = (rot: number, n: number, velocity = 0): number => {
  const step = 360 / n
  return -Math.round(-(rot + velocity) / step) * step
}

/** Поворот кольца, при котором карточка index окажется спереди, по кратчайшему пути. */
export const targetFor = (rot: number, index: number, n: number): number => rot + normalizeAngle(-index * (360 / n) - rot)

/** Радиус цилиндра, чтобы соседние карточки шириной cardW не перекрывались (gap — зазор). */
export const radiusFor = (n: number, cardW: number, gap: number): number => (cardW + gap) / 2 / Math.tan(Math.PI / n)

/** Прозрачность карточки по углу от переднего положения. */
export const cardOpacity = (rel: number): number => Math.max(0.12, 1 - Math.abs(rel) / 95)
