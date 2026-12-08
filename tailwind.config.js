/** @type {import('tailwindcss').Config} */
const rgb = name => `rgb(var(--${name}) / <alpha-value>)`
const brand = n => rgb(`brand-${n}`)
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    colors: {
      // «белый» — это цвет переднего плана: в тёмной теме белый, в светлой — тёмный. Так все text-white/…, border-white/… работают в обеих темах
      white: rgb('fg'),
      onbrand: '#fff',
      ink: rgb('g-950'),
      graphite: { 900: rgb('g-900'), 800: rgb('g-800'), 700: rgb('g-700'), 600: rgb('g-600') },
      brand: { 200: brand(200), 300: brand(300), 400: brand(400), 500: brand(500), 600: brand(600), 800: brand(800) }
    },
    keyframes: { marquee: { '0%,14%': { transform: 'translate3d(0,0,0)' }, '50%,64%': { transform: 'translate3d(var(--shift),0,0)' }, '100%': { transform: 'translate3d(0,0,0)' } }, 'view-in': { from: { opacity: '0', transform: 'translate3d(0,8px,0)' }, to: { opacity: '1', transform: 'none' } } },
    animation: { marquee: 'marquee 10s ease-in-out infinite', 'view-in': 'view-in 240ms cubic-bezier(.2,.8,.2,1) both' },
    fontFamily: { sans: ['Manrope', 'system-ui', 'sans-serif'], serif: ['"Cormorant Garamond"', 'ui-serif', 'Georgia', 'serif'] }
  } },
  plugins: []
}
