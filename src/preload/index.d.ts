import type { DevForgeApi } from '../shared/api'

declare global {
  interface Window {
    devforge: DevForgeApi
  }
}
