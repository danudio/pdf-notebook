export type PageNote = {
  pageNumber: number
  text: string
  updatedAt: string
}

export type HighlightColor = 'amber' | 'blue' | 'green' | 'rose'

export type HighlightAnnotation = {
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

export type NotesDraft = {
  version: number
  sourcePdfPath: string
  sourceFileName: string
  pageCount: number
  updatedAt: string
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

export type OpenPdfResult = {
  pdfPath: string
  fileName: string
  pdfData: Uint8Array
  draftPath: string
  savedDraft: NotesDraft | null
}

export type SaveNotesRequest = {
  pdfPath: string
  pageCount: number
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

export type SaveDraftResult = {
  draftPath: string
  updatedAt: string
}

export type ExportPdfRequest = {
  pdfPath: string
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

export type ExportPdfResult = {
  outputPath: string
}

export type RecentDocument = {
  pdfPath: string
  fileName: string
  draftPath: string
  lastOpenedAt: string
  lastPage: number
  zoom: number
}

export type PanelState = {
  isSessionPanelCollapsed: boolean
  isPageNotesPanelCollapsed: boolean
  isViewerToolbarCollapsed: boolean
}

export type SessionState = {
  version: number
  lastDocumentPath: string | null
  recentDocuments: RecentDocument[]
  panelState: PanelState
}

export type UpdateSessionRequest = {
  pdfPath: string
  fileName: string
  draftPath: string
  lastPage: number
  zoom: number
  panelState: PanelState
}

export type DesktopApi = {
  openPdf: () => Promise<OpenPdfResult | null>
  openPdfFromPath: (pdfPath: string) => Promise<OpenPdfResult | null>
  getSessionState: () => Promise<SessionState>
  updateSession: (payload: UpdateSessionRequest) => Promise<SessionState>
  saveDraft: (payload: SaveNotesRequest) => Promise<SaveDraftResult>
  exportAnnotatedPdf: (
    payload: ExportPdfRequest,
  ) => Promise<ExportPdfResult | null>
}