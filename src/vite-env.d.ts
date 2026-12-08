/// <reference types="vite/client" />
// Запасное объявление на случай, если в вашей версии vite/client нет типа для ?worker&url
declare module '*reverb-processor.ts?worker&url' {
  const url: string
  export default url
}
declare module '*limiter-processor.ts?worker&url' {
  const url: string
  export default url
}
