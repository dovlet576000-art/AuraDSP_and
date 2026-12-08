import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.auradsp.player',
  appName: 'AURA DSP',
  webDir: 'dist',
  backgroundColor: '#091007',
  android: { allowMixedContent: false, adjustMarginsForEdgeToEdge: 'force' }
}
export default config
