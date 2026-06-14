import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { constants as fsConstants, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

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

type SaveDraftRequest = {
  pdfPath: string
  pageCount: number
  notes: PageNote[]
  annotations: HighlightAnnotation[]
}

type ExportPdfRequest = {
  pdfPath: string
  notes: PageNote[]
  annotations: HighlightAnnotation[]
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

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const useRendererDevServer =
  !app.isPackaged && process.env.MARGIN_NOTE_FORCE_DIST !== '1'
const rendererDevUrl = 'http://localhost:5173'
const DRAFT_VERSION = 3
const SESSION_VERSION = 2
const DEFAULT_ZOOM = 1.14
const MIN_ZOOM = 0.8
const MAX_ZOOM = 4.4
const MAX_RECENT_DOCUMENTS = 8
const DEFAULT_HIGHLIGHT_COLOR: HighlightColor = 'amber'

const HIGHLIGHT_EXPORT_COLORS: Record<
  HighlightColor,
  {
    fill: [number, number, number]
    border: [number, number, number]
    badge: [number, number, number]
  }
> = {
  amber: {
    fill: [0.98, 0.85, 0.25],
    border: [0.93, 0.63, 0.1],
    badge: [0.94, 0.46, 0.18],
  },
  blue: {
    fill: [0.53, 0.81, 0.97],
    border: [0.17, 0.52, 0.83],
    badge: [0.12, 0.39, 0.69],
  },
  green: {
    fill: [0.58, 0.9, 0.67],
    border: [0.18, 0.61, 0.37],
    badge: [0.11, 0.45, 0.28],
  },
  rose: {
    fill: [0.98, 0.73, 0.78],
    border: [0.82, 0.31, 0.45],
    badge: [0.65, 0.19, 0.31],
  },
}

function createDefaultPanelState(): PanelState {
  return {
    isSessionPanelCollapsed: false,
    isPageNotesPanelCollapsed: false,
    isViewerToolbarCollapsed: false,
  }
}

function normalizePanelState(panelState: Partial<PanelState> | null | undefined): PanelState {
  return {
    isSessionPanelCollapsed: Boolean(panelState?.isSessionPanelCollapsed),
    isPageNotesPanelCollapsed: Boolean(panelState?.isPageNotesPanelCollapsed),
    isViewerToolbarCollapsed: Boolean(panelState?.isViewerToolbarCollapsed),
  }
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function normalizeHighlightColor(color: string | null | undefined): HighlightColor {
  if (color === 'amber' || color === 'blue' || color === 'green' || color === 'rose') {
    return color
  }

  return DEFAULT_HIGHLIGHT_COLOR
}

function isErrorWithCode(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === 'object' && error !== null && 'code' in error
}

function getPreloadPath() {
  return path.join(__dirname, 'preload.js')
}

function getRendererHtmlPath() {
  return path.resolve(__dirname, '../../dist/index.html')
}

function getDraftPath(pdfPath: string) {
  const directory = path.dirname(pdfPath)
  const baseName = path.basename(pdfPath, path.extname(pdfPath))
  return path.join(directory, `${baseName}.notes.json`)
}

function getAnnotatedPdfPath(pdfPath: string) {
  const directory = path.dirname(pdfPath)
  const baseName = path.basename(pdfPath, path.extname(pdfPath))
  return path.join(directory, `${baseName}.annotated.pdf`)
}

function getSessionPath() {
  return path.join(app.getPath('userData'), 'margin-note-session.json')
}

function createDefaultSessionState(): SessionState {
  return {
    version: SESSION_VERSION,
    lastDocumentPath: null,
    recentDocuments: [],
    panelState: createDefaultPanelState(),
  }
}

function normalizeNotes(notes: PageNote[]) {
  return notes
    .map((note) => ({
      pageNumber: note.pageNumber,
      text: note.text.trim(),
      updatedAt: note.updatedAt,
    }))
    .filter((note) => note.pageNumber > 0 && note.text.length > 0)
    .sort((left, right) => left.pageNumber - right.pageNumber)
}

function normalizeAnnotations(annotations: HighlightAnnotation[]) {
  return annotations
    .map((annotation) => {
      const x = clampNumber(annotation.rect.x, 0, 1)
      const y = clampNumber(annotation.rect.y, 0, 1)
      const width = clampNumber(annotation.rect.width, 0, 1 - x)
      const height = clampNumber(annotation.rect.height, 0, 1 - y)

      return {
        id: annotation.id,
        pageNumber: annotation.pageNumber,
        color: normalizeHighlightColor(annotation.color),
        text: annotation.text.trim(),
        updatedAt: annotation.updatedAt,
        rect: {
          x,
          y,
          width,
          height,
        },
      }
    })
    .filter(
      (annotation) =>
        annotation.pageNumber > 0 &&
        annotation.id.trim().length > 0 &&
        annotation.rect.width > 0.002 &&
        annotation.rect.height > 0.002,
    )
    .sort((left, right) => {
      if (left.pageNumber !== right.pageNumber) {
        return left.pageNumber - right.pageNumber
      }

      if (left.rect.y !== right.rect.y) {
        return left.rect.y - right.rect.y
      }

      return left.rect.x - right.rect.x
    })
}

function normalizeRecentDocument(document: UpdateSessionRequest): RecentDocument {
  return {
    pdfPath: document.pdfPath,
    fileName: document.fileName || path.basename(document.pdfPath),
    draftPath: document.draftPath || getDraftPath(document.pdfPath),
    lastOpenedAt: new Date().toISOString(),
    lastPage: Math.max(1, Math.round(document.lastPage)),
    zoom: clampNumber(document.zoom || DEFAULT_ZOOM, MIN_ZOOM, MAX_ZOOM),
  }
}

async function pathExists(filePath: string) {
  try {
    await fs.access(filePath, fsConstants.F_OK)
    return true
  } catch {
    return false
  }
}

async function readSessionState() {
  try {
    const content = await fs.readFile(getSessionPath(), 'utf8')
    return JSON.parse(content) as SessionState
  } catch (error) {
    if (isErrorWithCode(error) && error.code === 'ENOENT') {
      return createDefaultSessionState()
    }

    return createDefaultSessionState()
  }
}

async function writeSessionState(sessionState: SessionState) {
  await fs.writeFile(getSessionPath(), JSON.stringify(sessionState, null, 2), 'utf8')
}

async function getSessionState() {
  const rawSession = await readSessionState()
  const dedupedDocuments: RecentDocument[] = []
  const seenPaths = new Set<string>()

  for (const document of rawSession.recentDocuments ?? []) {
    if (
      !document ||
      typeof document.pdfPath !== 'string' ||
      document.pdfPath.length === 0 ||
      seenPaths.has(document.pdfPath) ||
      !(await pathExists(document.pdfPath))
    ) {
      continue
    }

    seenPaths.add(document.pdfPath)
    dedupedDocuments.push({
      pdfPath: document.pdfPath,
      fileName: document.fileName || path.basename(document.pdfPath),
      draftPath: document.draftPath || getDraftPath(document.pdfPath),
      lastOpenedAt: document.lastOpenedAt || new Date().toISOString(),
      lastPage: Math.max(1, Math.round(document.lastPage || 1)),
      zoom: clampNumber(document.zoom || DEFAULT_ZOOM, MIN_ZOOM, MAX_ZOOM),
    })

    if (dedupedDocuments.length >= MAX_RECENT_DOCUMENTS) {
      break
    }
  }

  const nextSession: SessionState = {
    version: SESSION_VERSION,
    lastDocumentPath:
      rawSession.lastDocumentPath && seenPaths.has(rawSession.lastDocumentPath)
        ? rawSession.lastDocumentPath
        : dedupedDocuments[0]?.pdfPath ?? null,
    recentDocuments: dedupedDocuments,
    panelState: normalizePanelState(rawSession.panelState),
  }

  await writeSessionState(nextSession)
  return nextSession
}

async function updateSessionState(document: UpdateSessionRequest) {
  const currentSession = await getSessionState()
  const nextDocument = normalizeRecentDocument(document)
  const recentDocuments = [
    nextDocument,
    ...currentSession.recentDocuments.filter(
      (currentDocument) => currentDocument.pdfPath !== nextDocument.pdfPath,
    ),
  ].slice(0, MAX_RECENT_DOCUMENTS)

  const nextSession: SessionState = {
    version: SESSION_VERSION,
    lastDocumentPath: nextDocument.pdfPath,
    recentDocuments,
    panelState: normalizePanelState(document.panelState),
  }

  await writeSessionState(nextSession)
  return nextSession
}

async function removeDocumentFromSession(pdfPath: string) {
  const currentSession = await getSessionState()
  const recentDocuments = currentSession.recentDocuments.filter(
    (document) => document.pdfPath !== pdfPath,
  )

  const nextSession: SessionState = {
    version: SESSION_VERSION,
    lastDocumentPath:
      currentSession.lastDocumentPath === pdfPath
        ? recentDocuments[0]?.pdfPath ?? null
        : currentSession.lastDocumentPath,
    recentDocuments,
    panelState: currentSession.panelState,
  }

  await writeSessionState(nextSession)
  return nextSession
}

async function readDraft(pdfPath: string) {
  const draftPath = getDraftPath(pdfPath)

  try {
    const content = await fs.readFile(draftPath, 'utf8')
    const parsed = JSON.parse(content) as Partial<NotesDraft>

    return {
      version: typeof parsed.version === 'number' ? parsed.version : DRAFT_VERSION,
      sourcePdfPath: parsed.sourcePdfPath || pdfPath,
      sourceFileName: parsed.sourceFileName || path.basename(pdfPath),
      pageCount: typeof parsed.pageCount === 'number' ? parsed.pageCount : 0,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      notes: normalizeNotes(Array.isArray(parsed.notes) ? parsed.notes : []),
      annotations: normalizeAnnotations(
        Array.isArray(parsed.annotations) ? parsed.annotations : [],
      ),
    }
  } catch (error) {
    if (isErrorWithCode(error) && error.code === 'ENOENT') {
      return null
    }

    throw error
  }
}

async function buildPdfPayload(pdfPath: string) {
  if (!(await pathExists(pdfPath))) {
    await removeDocumentFromSession(pdfPath)
    return null
  }

  const [pdfData, savedDraft] = await Promise.all([
    fs.readFile(pdfPath),
    readDraft(pdfPath),
  ])

  return {
    pdfPath,
    fileName: path.basename(pdfPath),
    pdfData: new Uint8Array(pdfData),
    draftPath: getDraftPath(pdfPath),
    savedDraft,
  }
}

function wrapText(text: string, maxCharacters: number) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let currentLine = ''

  for (const word of words) {
    const nextLine = currentLine ? `${currentLine} ${word}` : word

    if (nextLine.length <= maxCharacters) {
      currentLine = nextLine
      continue
    }

    if (currentLine) {
      lines.push(currentLine)
    }

    currentLine = word
  }

  if (currentLine) {
    lines.push(currentLine)
  }

  return lines.length > 0 ? lines : ['']
}

async function appendNotesSummary(
  pdfDocument: PDFDocument,
  sourceFileName: string,
  notes: PageNote[],
  annotations: HighlightAnnotation[],
) {
  const cleanedNotes = normalizeNotes(notes)
  const cleanedAnnotations = normalizeAnnotations(annotations)
  const bodyFont = await pdfDocument.embedFont(StandardFonts.Helvetica)
  const headingFont = await pdfDocument.embedFont(StandardFonts.HelveticaBold)
  const pageSize: [number, number] = [612, 792]
  const margin = 52
  const lineHeight = 18
  let page = pdfDocument.addPage(pageSize)
  let y = page.getHeight() - margin
  let pageIndex = 1

  const startPage = (continuation: boolean) => {
    page.drawText('Margin Note Export', {
      x: margin,
      y,
      size: 22,
      font: headingFont,
      color: rgb(0.12, 0.15, 0.22),
    })
    y -= 28

    page.drawText(sourceFileName, {
      x: margin,
      y,
      size: 12,
      font: bodyFont,
      color: rgb(0.36, 0.39, 0.47),
    })
    y -= 18

    page.drawText(
      `${continuation ? 'Continued notes' : 'Notes summary'} • ${new Date().toLocaleString()}`,
      {
        x: margin,
        y,
        size: 11,
        font: bodyFont,
        color: rgb(0.45, 0.48, 0.56),
      },
    )
    y -= 28

    page.drawLine({
      start: { x: margin, y },
      end: { x: page.getWidth() - margin, y },
      color: rgb(0.83, 0.86, 0.9),
      thickness: 1,
    })
    y -= 24
  }

  const ensureSpace = (requiredLines: number) => {
    if (y - requiredLines * lineHeight > margin) {
      return
    }

    page = pdfDocument.addPage(pageSize)
    pageIndex += 1
    y = page.getHeight() - margin
    startPage(pageIndex > 1)
  }

  startPage(false)

  if (cleanedNotes.length === 0 && cleanedAnnotations.length === 0) {
    page.drawText('No notes were added for this export.', {
      x: margin,
      y,
      size: 12,
      font: bodyFont,
      color: rgb(0.2, 0.24, 0.31),
    })
    return
  }

  const pages = Array.from(
    new Set([
      ...cleanedNotes.map((note) => note.pageNumber),
      ...cleanedAnnotations.map((annotation) => annotation.pageNumber),
    ]),
  ).sort((left, right) => left - right)

  for (const pageNumber of pages) {
    const pageNote = cleanedNotes.find((note) => note.pageNumber === pageNumber)
    const pageAnnotations = cleanedAnnotations.filter(
      (annotation) => annotation.pageNumber === pageNumber,
    )
    const annotationLineCount = pageAnnotations.reduce((total, annotation) => {
      const lineCount = wrapText(
        annotation.text || 'Highlight with no attached note.',
        82,
      ).length

      return total + lineCount + 2
    }, 0)
    const pageNoteLines = pageNote ? wrapText(pageNote.text, 84).length + 3 : 0

    ensureSpace(annotationLineCount + pageNoteLines + 4)

    page.drawText(`Page ${pageNumber}`, {
      x: margin,
      y,
      size: 13,
      font: headingFont,
      color: rgb(0.14, 0.18, 0.27),
    })
    y -= lineHeight

    if (pageNote) {
      page.drawText('Page note', {
        x: margin + 12,
        y,
        size: 10,
        font: headingFont,
        color: rgb(0.45, 0.31, 0.12),
      })
      y -= lineHeight

      for (const line of wrapText(pageNote.text, 84)) {
        ensureSpace(1)
        page.drawText(line, {
          x: margin + 24,
          y,
          size: 11,
          font: bodyFont,
          color: rgb(0.2, 0.24, 0.31),
        })
        y -= lineHeight
      }

      page.drawText(`Updated ${new Date(pageNote.updatedAt).toLocaleString()}`, {
        x: margin + 24,
        y,
        size: 10,
        font: bodyFont,
        color: rgb(0.45, 0.48, 0.56),
      })
      y -= lineHeight + 6
    }

    if (pageAnnotations.length > 0) {
      page.drawText('Highlights', {
        x: margin + 12,
        y,
        size: 10,
        font: headingFont,
        color: rgb(0.45, 0.31, 0.12),
      })
      y -= lineHeight

      pageAnnotations.forEach((annotation, index) => {
        const label = `${index + 1}.`
        const lines = wrapText(
          annotation.text || 'Highlight with no attached note.',
          82,
        )

        lines.forEach((line, lineIndex) => {
          ensureSpace(1)
          page.drawText(lineIndex === 0 ? `${label} ${line}` : `   ${line}`, {
            x: margin + 24,
            y,
            size: 11,
            font: bodyFont,
            color: rgb(0.2, 0.24, 0.31),
          })
          y -= lineHeight
        })

        page.drawText(`Updated ${new Date(annotation.updatedAt).toLocaleString()}`, {
          x: margin + 24,
          y,
        size: 11,
        font: bodyFont,
          color: rgb(0.45, 0.48, 0.56),
        })
        y -= lineHeight
      })
    }

    y -= lineHeight + 8
  }
}

async function drawInlineAnnotations(
  pdfDocument: PDFDocument,
  annotations: HighlightAnnotation[],
) {
  const badgeFont = await pdfDocument.embedFont(StandardFonts.HelveticaBold)
  const annotationsByPage = normalizeAnnotations(annotations).reduce<
    Record<number, HighlightAnnotation[]>
  >((collection, annotation) => {
    const bucket = collection[annotation.pageNumber] ?? []
    bucket.push(annotation)
    collection[annotation.pageNumber] = bucket
    return collection
  }, {})

  for (const [pageNumberString, pageAnnotations] of Object.entries(annotationsByPage)) {
    const pageNumber = Number(pageNumberString)

    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pdfDocument.getPageCount()) {
      continue
    }

    const page = pdfDocument.getPage(pageNumber - 1)
    const { width: pageWidth, height: pageHeight } = page.getSize()

    pageAnnotations.forEach((annotation, index) => {
      const palette = HIGHLIGHT_EXPORT_COLORS[annotation.color] ?? HIGHLIGHT_EXPORT_COLORS[DEFAULT_HIGHLIGHT_COLOR]
      const x = annotation.rect.x * pageWidth
      const width = annotation.rect.width * pageWidth
      const height = annotation.rect.height * pageHeight
      const y = pageHeight - annotation.rect.y * pageHeight - height
      const label = String(index + 1)
      const labelSize = 8
      const labelWidth = badgeFont.widthOfTextAtSize(label, labelSize)
      const badgeWidth = labelWidth + 8
      const badgeHeight = 14
      const badgeX = clampNumber(x + width - badgeWidth - 3, 3, pageWidth - badgeWidth - 3)
      const badgeY = clampNumber(y + height - badgeHeight - 3, 3, pageHeight - badgeHeight - 3)

      page.drawRectangle({
        x,
        y,
        width,
        height,
        color: rgb(...palette.fill),
        opacity: 0.34,
        borderColor: rgb(...palette.border),
        borderWidth: 0.9,
        borderOpacity: 0.9,
      })

      page.drawRectangle({
        x: badgeX,
        y: badgeY,
        width: badgeWidth,
        height: badgeHeight,
        color: rgb(...palette.badge),
      })

      page.drawText(label, {
        x: badgeX + (badgeWidth - labelWidth) / 2,
        y: badgeY + 3.5,
        size: labelSize,
        font: badgeFont,
        color: rgb(1, 0.98, 0.94),
      })
    })
  }
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1500,
    height: 980,
    minWidth: 1180,
    minHeight: 760,
    autoHideMenuBar: true,
    backgroundColor: '#0b0f14',
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  if (useRendererDevServer) {
    await window.loadURL(rendererDevUrl)
    return
  }

  await window.loadFile(getRendererHtmlPath())
}

function registerIpcHandlers() {
  ipcMain.handle('pdf:open', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return buildPdfPayload(result.filePaths[0])
  })

  ipcMain.handle('pdf:open-path', async (_event, pdfPath: string) => {
    return buildPdfPayload(pdfPath)
  })

  ipcMain.handle('session:get', async () => {
    return getSessionState()
  })

  ipcMain.handle('session:update', async (_event, payload: UpdateSessionRequest) => {
    return updateSessionState(payload)
  })

  ipcMain.handle('draft:save', async (_event, payload: SaveDraftRequest) => {
    const updatedAt = new Date().toISOString()
    const draft: NotesDraft = {
      version: DRAFT_VERSION,
      sourcePdfPath: payload.pdfPath,
      sourceFileName: path.basename(payload.pdfPath),
      pageCount: payload.pageCount,
      updatedAt,
      notes: normalizeNotes(payload.notes),
      annotations: normalizeAnnotations(payload.annotations),
    }

    const draftPath = getDraftPath(payload.pdfPath)
    await fs.writeFile(draftPath, JSON.stringify(draft, null, 2), 'utf8')

    return {
      draftPath,
      updatedAt,
    }
  })

  ipcMain.handle('pdf:export', async (_event, payload: ExportPdfRequest) => {
    const result = await dialog.showSaveDialog({
      title: 'Export annotated PDF',
      defaultPath: getAnnotatedPdfPath(payload.pdfPath),
      filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    })

    if (result.canceled || !result.filePath) {
      return null
    }

    const sourceBytes = await fs.readFile(payload.pdfPath)
    const pdfDocument = await PDFDocument.load(sourceBytes)
    await drawInlineAnnotations(pdfDocument, payload.annotations)
    await appendNotesSummary(
      pdfDocument,
      path.basename(payload.pdfPath),
      payload.notes,
      payload.annotations,
    )

    const pdfBytes = await pdfDocument.save()
    await fs.writeFile(result.filePath, pdfBytes)

    return {
      outputPath: result.filePath,
    }
  })
}

app.whenReady().then(async () => {
  registerIpcHandlers()
  await createWindow()

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})