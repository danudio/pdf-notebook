import { contextBridge, ipcRenderer } from 'electron'

type PageNote = {
  pageNumber: number
  text: string
  updatedAt: string
}

type HighlightColor = 'amber' | 'blue' | 'green' | 'rose'

type HighlightAnnotation = {
  id: string
  pageNumber: number
  color: HighlightColor
  text: string
  updatedAt: string
  rect: {
    x: number
    y: number
    width: number
    height: number
  }
}

type NotesDraft = {
  version: number
  sourcePdfPath: string
  sourceFileName: string
  pageCount: number
  updatedAt: string
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

type OpenPdfResult = {
  pdfPath: string
  fileName: string
  pdfData: Uint8Array
  draftPath: string
  savedDraft: NotesDraft | null
}

type SaveNotesRequest = {
  pdfPath: string
  pageCount: number
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

type SaveNotesResult = {
  draftPath: string
  updatedAt: string
}

type ExportPdfRequest = {
  pdfPath: string
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

type ExportPdfResult = {
  outputPath: string
}

type RecentDocument = {
  pdfPath: string
  fileName: string
  draftPath: string
  lastOpenedAt: string
  lastPage: number
  zoom: number
}

type PanelState = {
  isSessionPanelCollapsed: boolean
  isPageNotesPanelCollapsed: boolean
  isViewerToolbarCollapsed: boolean
}

type SessionState = {
  version: number
  lastDocumentPath: string | null
  recentDocuments: RecentDocument[]
  panelState: PanelState
}

type UpdateSessionRequest = {
  pdfPath: string
  fileName: string
  draftPath: string
  lastPage: number
  zoom: number
  panelState: PanelState
}

const desktopApi = {
  openPdf: () => ipcRenderer.invoke('pdf:open') as Promise<OpenPdfResult | null>,
  openPdfFromPath: (pdfPath: string) =>
    ipcRenderer.invoke('pdf:open-path', pdfPath) as Promise<OpenPdfResult | null>,
  getSessionState: () => ipcRenderer.invoke('session:get') as Promise<SessionState>,
  updateSession: (payload: UpdateSessionRequest) =>
    ipcRenderer.invoke('session:update', payload) as Promise<SessionState>,
  saveDraft: (payload: SaveNotesRequest) =>
    ipcRenderer.invoke('draft:save', payload) as Promise<SaveNotesResult>,
  exportAnnotatedPdf: (payload: ExportPdfRequest) =>
    ipcRenderer.invoke('pdf:export', payload) as Promise<ExportPdfResult | null>,
}

contextBridge.exposeInMainWorld('desktopApi', desktopApi)