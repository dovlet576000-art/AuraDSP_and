/** Новый уникальный id. crypto.randomUUID есть только в защищённом контексте (https/localhost), поэтому запасной вариант для http по LAN. */
export const newId = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`)
