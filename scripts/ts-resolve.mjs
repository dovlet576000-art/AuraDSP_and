// Помощник для Node: понимает алиас '@/…' и импорты без расширения .ts (только для скриптов проверки).
export async function resolve(spec, ctx, next) {
  const isAlias = spec.startsWith('@/')
  if (isAlias || spec.startsWith('./') || spec.startsWith('../')) {
    const base = isAlias ? new URL('../src/' + spec.slice(2), import.meta.url).href : new URL(spec, ctx.parentURL).href
    for (const ext of ['', '.ts', '/index.ts']) {
      try { return await next(base + ext, ctx) } catch { /* пробуем следующий вариант */ }
    }
  }
  return next(spec, ctx)
}
