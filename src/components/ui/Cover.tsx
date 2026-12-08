import { useEffect, useState } from 'react'
import { Logo } from '@/components/ui/Icon'

/** Обложка трека; если её нет (сервер ответил 404) — логотип. */
export function Cover({ src, size = 20, className = 'h-full w-full object-cover' }: { src?: string; size?: number; className?: string }) {
  const [bad, setBad] = useState(false)
  useEffect(() => { setBad(false) }, [src])
  if (!src || bad) return <span className="grid h-full w-full place-items-center"><Logo size={size} /></span>
  return <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBad(true)} className={className} />
}
