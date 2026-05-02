import type { DesktopApi } from '../lib/desktop-api'

declare global {
  interface Window {
    desktopApi?: DesktopApi
    __marginNoteTestState?: unknown
  }
}

export {}