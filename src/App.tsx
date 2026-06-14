import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent,
} from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  FileDown,
  FileText,
  FileUp,
  Highlighter,
  History,
  LoaderCircle,
  Minimize2,
  Save,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import './App.css'
import type {
  HighlightAnnotation,
  HighlightColor,
  OpenPdfResult,
  PanelState,
  PageNote,
  RecentDocument,
} from './lib/desktop-api'
import { isPdfRenderCancellation, loadPdfDocument, renderPdfPage } from './lib/pdf'

type ActiveDocument = {
  pdfPath: string
  fileName: string
  pageCount: number
  draftPath: string
}

type DraftSelection = {
  startX: number
  startY: number
  currentX: number
  currentY: number
}

type PagePoint = {
  x: number
  y: number
}

type PageRect = {
  x: number
  y: number
  width: number
  height: number
}

type RestoreState = {
  page?: number
  zoom?: number
}

type PageViewportMode = 'normal' | 'extend-horizontal'
type PageRotation = 0 | 90 | 180 | 270

const PAGE_VIEWPORT_MODES: Array<{
  value: PageViewportMode
  label: string
  description: string
}> = [
  {
    value: 'normal',
    label: 'Normal',
    description: 'Use the current manual zoom level.',
  },
  {
    value: 'extend-horizontal',
    label: 'Extend Horizontally',
    description: 'Fit the page to the available width.',
  },
]

const DEFAULT_ZOOM = 1.14
const MIN_ZOOM = 0.8
const MAX_ZOOM = 4.4
const AUTOSAVE_DELAY = 1200
const DEFAULT_HIGHLIGHT_COLOR: HighlightColor = 'amber'
const HIGHLIGHT_COLOR_ORDER: HighlightColor[] = ['amber', 'blue', 'green', 'rose']

const HIGHLIGHT_COLOR_THEMES: Record<
  HighlightColor,
  {
    label: string
    accent: string
    border: string
    fill: string
    fillActive: string
    badge: string
    shadow: string
    draftBorder: string
    draftFill: string
  }
> = {
  amber: {
    label: 'Amber',
    accent: '#d98d14',
    border: 'rgba(224, 142, 12, 0.85)',
    fill: 'rgba(248, 216, 83, 0.28)',
    fillActive: 'rgba(248, 216, 83, 0.38)',
    badge: 'rgba(206, 111, 66, 0.95)',
    shadow: 'rgba(206, 111, 66, 0.24)',
    draftBorder: 'rgba(206, 111, 66, 0.85)',
    draftFill: 'rgba(248, 216, 83, 0.2)',
  },
  blue: {
    label: 'Blue',
    accent: '#2f7ac7',
    border: 'rgba(41, 123, 199, 0.88)',
    fill: 'rgba(109, 188, 242, 0.28)',
    fillActive: 'rgba(109, 188, 242, 0.38)',
    badge: 'rgba(28, 95, 165, 0.96)',
    shadow: 'rgba(28, 95, 165, 0.26)',
    draftBorder: 'rgba(28, 95, 165, 0.84)',
    draftFill: 'rgba(109, 188, 242, 0.18)',
  },
  green: {
    label: 'Green',
    accent: '#2e8d57',
    border: 'rgba(49, 144, 90, 0.88)',
    fill: 'rgba(110, 212, 143, 0.26)',
    fillActive: 'rgba(110, 212, 143, 0.36)',
    badge: 'rgba(33, 119, 72, 0.95)',
    shadow: 'rgba(33, 119, 72, 0.22)',
    draftBorder: 'rgba(33, 119, 72, 0.84)',
    draftFill: 'rgba(110, 212, 143, 0.18)',
  },
  rose: {
    label: 'Rose',
    accent: '#c15174',
    border: 'rgba(193, 81, 116, 0.88)',
    fill: 'rgba(236, 146, 173, 0.28)',
    fillActive: 'rgba(236, 146, 173, 0.38)',
    badge: 'rgba(162, 55, 94, 0.95)',
    shadow: 'rgba(162, 55, 94, 0.24)',
    draftBorder: 'rgba(162, 55, 94, 0.84)',
    draftFill: 'rgba(236, 146, 173, 0.18)',
  },
}

function getHighlightColorTheme(color: HighlightColor) {
  return HIGHLIGHT_COLOR_THEMES[color] ?? HIGHLIGHT_COLOR_THEMES[DEFAULT_HIGHLIGHT_COLOR]
}

function getHighlightColorStyles(color: HighlightColor): CSSProperties {
  const theme = getHighlightColorTheme(color)

  return {
    '--annotation-accent': theme.accent,
    '--annotation-border': theme.border,
    '--annotation-fill': theme.fill,
    '--annotation-fill-active': theme.fillActive,
    '--annotation-badge': theme.badge,
    '--annotation-shadow': theme.shadow,
    '--annotation-draft-border': theme.draftBorder,
    '--annotation-draft-fill': theme.draftFill,
  } as CSSProperties
}

type HighlightColorPickerProps = {
  label: string
  selectedColor: HighlightColor
  onSelectColor: (color: HighlightColor) => void
  compact?: boolean
}

function HighlightColorPicker({
  label,
  selectedColor,
  onSelectColor,
  compact = false,
}: HighlightColorPickerProps) {
  return (
    <div
      className={`highlight-color-picker ${compact ? 'highlight-color-picker--compact' : ''}`}
      role="group"
      aria-label={label}
    >
      <span className="highlight-color-picker-label">{label}</span>
      <div className="highlight-color-options">
        {HIGHLIGHT_COLOR_ORDER.map((color) => {
          const theme = getHighlightColorTheme(color)

          return (
            <button
              key={color}
              type="button"
              className={`highlight-color-button ${selectedColor === color ? 'active' : ''}`}
              aria-label={`Set ${label.toLowerCase()} to ${theme.label}`}
              aria-pressed={selectedColor === color}
              title={theme.label}
              style={{ '--highlight-button-accent': theme.accent } as CSSProperties}
              onClick={() => onSelectColor(color)}
            >
              <span
                className="highlight-color-swatch"
                style={{ backgroundColor: theme.accent }}
                aria-hidden={true}
              />
              <span className="highlight-color-button-label">{theme.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

function toNotesMap(notes: PageNote[]) {
  return notes.reduce<Record<number, PageNote>>((collection, note) => {
    if (note.pageNumber > 0 && note.text.trim()) {
      collection[note.pageNumber] = {
        pageNumber: note.pageNumber,
        text: note.text,
        updatedAt: note.updatedAt,
      }
    }

    return collection
  }, {})
}

function getSortedNotes(notesByPage: Record<number, PageNote>) {
  return Object.values(notesByPage)
    .filter((note) => note.text.trim().length > 0)
    .sort((left, right) => left.pageNumber - right.pageNumber)
}

function getSortedAnnotations(annotations: HighlightAnnotation[]) {
  return [...annotations].sort((left, right) => {
    if (left.pageNumber !== right.pageNumber) {
      return left.pageNumber - right.pageNumber
    }

    if (left.rect.y !== right.rect.y) {
      return left.rect.y - right.rect.y
    }

    return left.rect.x - right.rect.x
  })
}

function getPageActivity(annotations: HighlightAnnotation[]) {
  const activityMap = new Map<
    number,
    { pageNumber: number; annotationCount: number; notePreview: string | null }
  >()

  annotations.forEach((annotation) => {
    const current = activityMap.get(annotation.pageNumber)
    const preview = summarizeAnnotation(annotation)

    activityMap.set(annotation.pageNumber, {
      pageNumber: annotation.pageNumber,
      annotationCount: (current?.annotationCount ?? 0) + 1,
      notePreview: current?.notePreview ?? (preview.length > 0 ? preview : null),
    })
  })

  return [...activityMap.values()].sort((left, right) => left.pageNumber - right.pageNumber)
}

function formatTimestamp(value: string | null) {
  if (!value) {
    return 'Not saved yet'
  }

  const parsedDate = new Date(value)
  return Number.isNaN(parsedDate.getTime())
    ? value
    : parsedDate.toLocaleString()
}

function getFileLeafName(filePath: string) {
  return filePath.split(/[/\\]/).at(-1) ?? filePath
}

function summarizeNote(text: string) {
  const compactText = text.replace(/\s+/g, ' ').trim()
  return compactText.length <= 72 ? compactText : `${compactText.slice(0, 72)}...`
}

function summarizeAnnotation(annotation: HighlightAnnotation) {
  return annotation.text.trim().length > 0 ? summarizeNote(annotation.text) : ''
}

function createAnnotationId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
}

function normalizeDraftSelection(selection: DraftSelection) {
  const left = Math.min(selection.startX, selection.currentX)
  const top = Math.min(selection.startY, selection.currentY)
  const right = Math.max(selection.startX, selection.currentX)
  const bottom = Math.max(selection.startY, selection.currentY)

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  }
}

function normalizeRotation(rotation: number): PageRotation {
  const normalizedRotation = ((rotation % 360) + 360) % 360

  if (
    normalizedRotation === 0 ||
    normalizedRotation === 90 ||
    normalizedRotation === 180 ||
    normalizedRotation === 270
  ) {
    return normalizedRotation
  }

  return 0
}

function transformPointForDisplay(point: PagePoint, rotation: PageRotation): PagePoint {
  switch (rotation) {
    case 90:
      return { x: 1 - point.y, y: point.x }
    case 180:
      return { x: 1 - point.x, y: 1 - point.y }
    case 270:
      return { x: point.y, y: 1 - point.x }
    default:
      return point
  }
}

function transformPointToPage(point: PagePoint, rotation: PageRotation): PagePoint {
  switch (rotation) {
    case 90:
      return { x: point.y, y: 1 - point.x }
    case 180:
      return { x: 1 - point.x, y: 1 - point.y }
    case 270:
      return { x: 1 - point.y, y: point.x }
    default:
      return point
  }
}

function transformRectForDisplay(rect: PageRect, rotation: PageRotation): PageRect {
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x, y: rect.y + rect.height },
    { x: rect.x + rect.width, y: rect.y + rect.height },
  ].map((point) => transformPointForDisplay(point, rotation))

  const xs = corners.map((point) => point.x)
  const ys = corners.map((point) => point.y)

  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  }
}

function getViewportModeSummary(viewportMode: PageViewportMode, zoom: number) {
  if (viewportMode === 'extend-horizontal') {
    return 'Width fit'
  }

  return `Manual zoom ${Math.round(zoom * 100)}%`
}

function getRenderRotation(page: PDFPageProxy, rotationOffset: PageRotation) {
  if (rotationOffset === 0) {
    return undefined
  }

  return normalizeRotation(page.rotate + rotationOffset)
}

function getPanelState(
  isSessionPanelCollapsed: boolean,
  isPageNotesPanelCollapsed: boolean,
  isViewerToolbarCollapsed: boolean,
): PanelState {
  return {
    isSessionPanelCollapsed,
    isPageNotesPanelCollapsed,
    isViewerToolbarCollapsed,
  }
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const paperStackRef = useRef<HTMLDivElement | null>(null)
  const viewerStageRef = useRef<HTMLDivElement | null>(null)
  const shellRef = useRef<HTMLDivElement | null>(null)
  const pdfDocumentRef = useRef<PDFDocumentProxy | null>(null)
  const isPersistingDraftRef = useRef(false)
  const pendingPersistModeRef = useRef<'manual' | 'auto' | null>(null)
  const pendingZoomAnchorRef = useRef<{
    pageNumber: number
    relativeX: number
    relativeY: number
  } | null>(null)
  const latestDraftSnapshotRef = useRef<{
    activeDocument: ActiveDocument | null
    sortedNotes: PageNote[]
    sortedAnnotations: HighlightAnnotation[]
    draftRevision: number
    lastSavedRevision: number
  }>({
    activeDocument: null,
    sortedNotes: [],
    sortedAnnotations: [],
    draftRevision: 0,
    lastSavedRevision: 0,
  })
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null)
  const [activeDocument, setActiveDocument] = useState<ActiveDocument | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageField, setPageField] = useState('1')
  const [zoom, setZoom] = useState(DEFAULT_ZOOM)
  const [pageViewportMode, setPageViewportMode] = useState<PageViewportMode>('normal')
  const [pageRotation, setPageRotation] = useState<PageRotation>(0)
  const [notesByPage, setNotesByPage] = useState<Record<number, PageNote>>({})
  const [annotations, setAnnotations] = useState<HighlightAnnotation[]>([])
  const [selectedHighlightColor, setSelectedHighlightColor] = useState<HighlightColor>(
    DEFAULT_HIGHLIGHT_COLOR,
  )
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null)
  const [draftSelection, setDraftSelection] = useState<DraftSelection | null>(null)
  const [isHighlightMode, setIsHighlightMode] = useState(false)
  const [pageViewport, setPageViewport] = useState({ width: 0, height: 0 })
  const [recentDocuments, setRecentDocuments] = useState<RecentDocument[]>([])
  const [isSessionPanelCollapsed, setIsSessionPanelCollapsed] = useState(false)
  const [isPageNotesPanelCollapsed, setIsPageNotesPanelCollapsed] = useState(false)
  const [isViewerToolbarCollapsed, setIsViewerToolbarCollapsed] = useState(false)
  const [isPdfFocusMode, setIsPdfFocusMode] = useState(false)
  const [isLoadingDocument, setIsLoadingDocument] = useState(false)
  const [isRenderingPage, setIsRenderingPage] = useState(false)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const [isAutosaving, setIsAutosaving] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [isRestoringSession, setIsRestoringSession] = useState(false)
  const [paperStackWidth, setPaperStackWidth] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [lastExportPath, setLastExportPath] = useState<string | null>(null)
  const [draftRevision, setDraftRevision] = useState(0)
  const [lastSavedRevision, setLastSavedRevision] = useState(0)
  const [restoredDocumentPath, setRestoredDocumentPath] = useState<string | null>(null)

  const sortedNotes = getSortedNotes(notesByPage)
  const sortedAnnotations = getSortedAnnotations(annotations)
  const pageActivity = getPageActivity(sortedAnnotations)
  const currentPageAnnotations = sortedAnnotations.filter(
    (annotation) => annotation.pageNumber === currentPage,
  )
  const selectedAnnotation =
    currentPageAnnotations.find((annotation) => annotation.id === selectedAnnotationId) ?? null
  const selectedAnnotationIndex = selectedAnnotation
    ? currentPageAnnotations.findIndex((annotation) => annotation.id === selectedAnnotation.id) + 1
    : null
  const draftRect = draftSelection ? normalizeDraftSelection(draftSelection) : null
  const displayedAnnotations = currentPageAnnotations.map((annotation) => ({
    ...annotation,
    displayRect: transformRectForDisplay(annotation.rect, pageRotation),
    colorStyle: getHighlightColorStyles(annotation.color),
    colorTheme: getHighlightColorTheme(annotation.color),
  }))
  const displayedDraftRect = draftRect ? transformRectForDisplay(draftRect, pageRotation) : null
  const displayedDraftColorStyle = getHighlightColorStyles(selectedHighlightColor)
  const pageRotationLabel = pageRotation === 0 ? 'Upright' : `${pageRotation}°`
  const showFocusAnnotationPanel =
    isPdfFocusMode && (isHighlightMode || currentPageAnnotations.length > 0 || !!selectedAnnotation)
  const currentPanelState = getPanelState(
    isSessionPanelCollapsed,
    isPageNotesPanelCollapsed,
    isViewerToolbarCollapsed,
  )
  const isDirty = draftRevision !== lastSavedRevision
  const draftStatus = isAutosaving
    ? 'Autosaving...'
    : isSavingDraft
      ? 'Saving draft...'
      : isDirty
        ? 'Unsaved edits'
        : 'Draft in sync'
  const draftStatusClass = isAutosaving || isSavingDraft ? 'pending' : isDirty ? 'warning' : 'success'
  const viewportModeSummary = getViewportModeSummary(pageViewportMode, zoom)
  const shellClassName = ['shell', isPdfFocusMode ? 'shell--pdf-focus' : '']
    .filter(Boolean)
    .join(' ')
  const workspaceClassName = [
    'workspace',
    isSessionPanelCollapsed ? 'workspace--session-collapsed' : '',
    isPageNotesPanelCollapsed ? 'workspace--notes-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ')

  latestDraftSnapshotRef.current = {
    activeDocument,
    sortedNotes,
    sortedAnnotations,
    draftRevision,
    lastSavedRevision,
  }

  function captureZoomAnchor() {
    const viewerStage = viewerStageRef.current
    const canvas = canvasRef.current

    if (!viewerStage || !canvas) {
      pendingZoomAnchorRef.current = null
      return
    }

    const stageRect = viewerStage.getBoundingClientRect()
    const canvasRect = canvas.getBoundingClientRect()

    if (
      stageRect.width === 0 ||
      stageRect.height === 0 ||
      canvasRect.width === 0 ||
      canvasRect.height === 0
    ) {
      pendingZoomAnchorRef.current = null
      return
    }

    const stageCenterX = stageRect.left + stageRect.width / 2
    const stageCenterY = stageRect.top + stageRect.height / 2

    pendingZoomAnchorRef.current = {
      pageNumber: currentPage,
      relativeX: clamp((stageCenterX - canvasRect.left) / canvasRect.width, 0, 1),
      relativeY: clamp((stageCenterY - canvasRect.top) / canvasRect.height, 0, 1),
    }
  }

  if (navigator.webdriver) {
    window.__marginNoteTestState = {
      currentPage,
      notesByPage,
      annotations: sortedAnnotations,
      panelState: currentPanelState,
      draftRevision,
      lastSavedRevision,
    }
  }

  useEffect(() => {
    setPageField(String(currentPage))
  }, [currentPage])

  useEffect(() => {
    return () => {
      void pdfDocumentRef.current?.destroy()
    }
  }, [])

  useEffect(() => {
    if (selectedAnnotationId && !selectedAnnotation) {
      setSelectedAnnotationId(null)
    }
  }, [selectedAnnotation, selectedAnnotationId])

  useEffect(() => {
    function handleFullscreenChange() {
      if (!document.fullscreenElement) {
        setIsPdfFocusMode(false)
      }
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [])

  useEffect(() => {
    if (!activeDocument) {
      return
    }

    function scrollViewerStage(horizontalDelta: number, verticalDelta: number) {
      viewerStageRef.current?.scrollBy({
        left: horizontalDelta,
        top: verticalDelta,
        behavior: 'auto',
      })
    }

    function handleWindowKeyDown(event: KeyboardEvent) {
      const isZoomInShortcut =
        event.key === '+' || event.code === 'NumpadAdd' || (event.code === 'Equal' && event.shiftKey)
      const isZoomOutShortcut = event.key === '-' || event.code === 'NumpadSubtract'

      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        isTypingTarget(event.target)
      ) {
        return
      }

      if (event.key === 'Escape' && isPdfFocusMode) {
        event.preventDefault()

        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {
            setIsPdfFocusMode(false)
          })
        } else {
          setIsPdfFocusMode(false)
        }

        return
      }

      if (isZoomInShortcut) {
        event.preventDefault()
        handleZoomChange(zoom + 0.1)
        return
      }

      if (isZoomOutShortcut) {
        event.preventDefault()
        handleZoomChange(zoom - 0.1)
        return
      }

      if (event.shiftKey) {
        return
      }

      const verticalScrollStep = Math.max(
        96,
        Math.round((viewerStageRef.current?.clientHeight ?? 0) * 0.14),
      )
      const horizontalScrollStep = Math.max(
        80,
        Math.round((viewerStageRef.current?.clientWidth ?? 0) * 0.12),
      )

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        scrollViewerStage(-horizontalScrollStep, 0)
        return
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        scrollViewerStage(horizontalScrollStep, 0)
        return
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault()
        scrollViewerStage(0, -verticalScrollStep)
        return
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault()
        scrollViewerStage(0, verticalScrollStep)
        return
      }

      if (event.key === 'PageUp') {
        event.preventDefault()
        goToPage(currentPage - 1)
        return
      }

      if (event.key === 'PageDown') {
        event.preventDefault()
        goToPage(currentPage + 1)
      }
    }

    window.addEventListener('keydown', handleWindowKeyDown)

    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown)
    }
  }, [activeDocument, currentPage, isPdfFocusMode, pageViewportMode, zoom])

  useEffect(() => {
    if (!activeDocument || pageViewportMode !== 'extend-horizontal' || !paperStackRef.current) {
      setPaperStackWidth(0)
      return
    }

    const paperStack = paperStackRef.current
    const updateWidth = () => {
      setPaperStackWidth(paperStack.clientWidth)
    }

    updateWidth()

    if (typeof ResizeObserver === 'undefined') {
      return
    }

    const resizeObserver = new ResizeObserver(() => {
      updateWidth()
    })

    resizeObserver.observe(paperStack)

    return () => {
      resizeObserver.disconnect()
    }
  }, [activeDocument, pageViewportMode])

  useEffect(() => {
    if (!pdfDocument || !canvasRef.current || !activeDocument) {
      return
    }

    let disposed = false
    let renderTask: ReturnType<typeof renderPdfPage>['task'] | null = null

    setIsRenderingPage(true)

    void (async () => {
      try {
        const page = await pdfDocument.getPage(currentPage)

        if (disposed || !canvasRef.current) {
          return
        }

        let renderScale = zoom
        const renderRotation = getRenderRotation(page, pageRotation)

        if (pageViewportMode === 'extend-horizontal' && paperStackRef.current) {
          const baseViewport = page.getViewport({ scale: 1, rotation: renderRotation })
          const computedStyle = window.getComputedStyle(paperStackRef.current)
          const horizontalPadding =
            parseFloat(computedStyle.paddingLeft) + parseFloat(computedStyle.paddingRight)
          const availableWidth = paperStackRef.current.clientWidth - horizontalPadding

          if (baseViewport.width > 0 && availableWidth > 0) {
            renderScale = clamp(availableWidth / baseViewport.width, 0.45, 3)
          }
        }

        const renderedPage = renderPdfPage(page, canvasRef.current, {
          scale: renderScale,
          rotation: renderRotation,
        })

        renderTask = renderedPage.task
        setPageViewport({
          width: renderedPage.viewport.width,
          height: renderedPage.viewport.height,
        })
        await renderTask.promise
      } catch (error) {
        if (!disposed && !isPdfRenderCancellation(error)) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Unable to render this PDF page.',
          )
        }
      } finally {
        if (!disposed) {
          setIsRenderingPage(false)
        }
      }
    })()

    return () => {
      disposed = true
      renderTask?.cancel()
    }
  }, [activeDocument, currentPage, pageRotation, pageViewportMode, paperStackWidth, pdfDocument, zoom])

  useLayoutEffect(() => {
    const pendingZoomAnchor = pendingZoomAnchorRef.current
    const viewerStage = viewerStageRef.current
    const canvas = canvasRef.current

    if (
      !pendingZoomAnchor ||
      pendingZoomAnchor.pageNumber !== currentPage ||
      !viewerStage ||
      !canvas
    ) {
      return
    }

    const stageRect = viewerStage.getBoundingClientRect()
    const canvasRect = canvas.getBoundingClientRect()

    if (
      stageRect.width === 0 ||
      stageRect.height === 0 ||
      canvasRect.width === 0 ||
      canvasRect.height === 0
    ) {
      return
    }

    const stageCenterX = stageRect.left + stageRect.width / 2
    const stageCenterY = stageRect.top + stageRect.height / 2
    const targetX = canvasRect.left + canvasRect.width * pendingZoomAnchor.relativeX
    const targetY = canvasRect.top + canvasRect.height * pendingZoomAnchor.relativeY

    viewerStage.scrollBy({
      left: targetX - stageCenterX,
      top: targetY - stageCenterY,
      behavior: 'auto',
    })

    pendingZoomAnchorRef.current = null
  }, [currentPage, pageViewport.height, pageViewport.width])

  useEffect(() => {
    const desktopApi = window.desktopApi

    if (!desktopApi) {
      return
    }

    let cancelled = false

    setIsRestoringSession(true)

    void (async () => {
      try {
        const sessionState = await desktopApi.getSessionState()

        if (cancelled) {
          return
        }

        setRecentDocuments(sessionState.recentDocuments)
        setIsSessionPanelCollapsed(sessionState.panelState.isSessionPanelCollapsed)
        setIsPageNotesPanelCollapsed(sessionState.panelState.isPageNotesPanelCollapsed)
        setIsViewerToolbarCollapsed(sessionState.panelState.isViewerToolbarCollapsed)

        if (!sessionState.lastDocumentPath) {
          return
        }

        const recentDocument = sessionState.recentDocuments.find(
          (document) => document.pdfPath === sessionState.lastDocumentPath,
        )

        const restored = await openDocumentFromPath(sessionState.lastDocumentPath, {
          page: recentDocument?.lastPage,
          zoom: recentDocument?.zoom,
        }, true)

        if (!cancelled && restored) {
          setRestoredDocumentPath(sessionState.lastDocumentPath)
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Unable to restore the previous session.',
          )
        }
      } finally {
        if (!cancelled) {
          setIsRestoringSession(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const desktopApi = window.desktopApi

    if (!desktopApi || !activeDocument) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      void (async () => {
        try {
          const sessionState = await desktopApi.updateSession({
            pdfPath: activeDocument.pdfPath,
            fileName: activeDocument.fileName,
            draftPath: activeDocument.draftPath,
            lastPage: currentPage,
            zoom,
            panelState: currentPanelState,
          })

          setRecentDocuments(sessionState.recentDocuments)
        } catch {
          // Session persistence should not block the reader workflow.
        }
      })()
    }, 250)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [
    activeDocument?.draftPath,
    activeDocument?.fileName,
    activeDocument?.pdfPath,
    currentPage,
    isPageNotesPanelCollapsed,
    isSessionPanelCollapsed,
    isViewerToolbarCollapsed,
    zoom,
  ])

  useEffect(() => {
    if (!window.desktopApi || !activeDocument || !isDirty) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      void persistDraft('auto')
    }, AUTOSAVE_DELAY)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [activeDocument, draftRevision, isDirty])

  async function loadDocumentIntoWorkspace(
    result: OpenPdfResult | null,
    restoreState?: RestoreState,
  ) {
    if (!result) {
      return false
    }

    const loadedPdf = await loadPdfDocument(result.pdfData)
    const previousDocument = pdfDocumentRef.current
    const nextPage = clamp(restoreState?.page ?? 1, 1, loadedPdf.numPages)

    pdfDocumentRef.current = loadedPdf
    setPdfDocument(loadedPdf)
    setActiveDocument({
      pdfPath: result.pdfPath,
      fileName: result.fileName,
      pageCount: loadedPdf.numPages,
      draftPath: result.draftPath,
    })
    setCurrentPage(nextPage)
    setZoom(clamp(restoreState?.zoom ?? DEFAULT_ZOOM, MIN_ZOOM, MAX_ZOOM))
    setNotesByPage(toNotesMap(result.savedDraft?.notes ?? []))
    setAnnotations(getSortedAnnotations(result.savedDraft?.annotations ?? []))
    setSelectedAnnotationId(null)
    setDraftSelection(null)
    setIsHighlightMode(false)
    setPageViewport({ width: 0, height: 0 })
    setLastSavedAt(result.savedDraft?.updatedAt ?? null)
    setLastExportPath(null)
    setDraftRevision(0)
    setLastSavedRevision(0)

    await previousDocument?.destroy()
    return true
  }

  async function openDocumentFromPath(
    pdfPath: string,
    restoreState?: RestoreState,
    silentFailure = false,
  ) {
    if (!window.desktopApi) {
      return false
    }

    try {
      const result = await window.desktopApi.openPdfFromPath(pdfPath)

      if (!result) {
        if (!silentFailure) {
          setErrorMessage('That PDF is no longer available at its saved location.')
        }
        return false
      }

      return loadDocumentIntoWorkspace(result, restoreState)
    } catch (error) {
      if (!silentFailure) {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to reopen the selected PDF.',
        )
      }
      return false
    }
  }

  async function handleOpenPdf() {
    if (!window.desktopApi) {
      setErrorMessage('Desktop bridge unavailable. Start the UI through Electron.')
      return
    }

    setErrorMessage(null)
    setIsLoadingDocument(true)

    try {
      const result = await window.desktopApi.openPdf()

      if (await loadDocumentIntoWorkspace(result)) {
        setRestoredDocumentPath(null)
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to open the selected PDF.',
      )
    } finally {
      setIsLoadingDocument(false)
    }
  }

  function goToPage(pageNumber: number) {
    if (!activeDocument) {
      return
    }

    const nextPage = clamp(pageNumber, 1, activeDocument.pageCount)
    setCurrentPage(nextPage)
  }

  function handlePageFieldSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    goToPage(Number(pageField) || currentPage)
  }

  function handleZoomChange(nextZoom: number) {
    const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM)

    if (pageViewportMode === 'normal' && clampedZoom === zoom) {
      return
    }

    captureZoomAnchor()

    if (pageViewportMode !== 'normal') {
      setPageViewportMode('normal')
    }

    setZoom(clampedZoom)
  }

  function handleViewportModeChange(nextMode: PageViewportMode) {
    setDraftSelection(null)
    setPageViewportMode(nextMode)
  }

  function handlePageRotationChange(nextRotation: PageRotation) {
    setDraftSelection(null)
    setPageRotation(nextRotation)
  }

  function handleRotatePage(direction: 'left' | 'right') {
    setDraftSelection(null)
    setPageRotation((currentRotation) =>
      normalizeRotation(currentRotation + (direction === 'right' ? 90 : -90)),
    )
  }

  function handleAnnotationPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!activeDocument || !isHighlightMode || event.button !== 0) {
      return
    }

    if (event.target !== event.currentTarget) {
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()

    if (bounds.width === 0 || bounds.height === 0) {
      return
    }

    const pointerPoint = transformPointToPage(
      {
        x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
        y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
      },
      pageRotation,
    )

    event.currentTarget.setPointerCapture(event.pointerId)
    setDraftSelection({
      startX: pointerPoint.x,
      startY: pointerPoint.y,
      currentX: pointerPoint.x,
      currentY: pointerPoint.y,
    })
    setSelectedAnnotationId(null)
  }

  function handleAnnotationPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!draftSelection) {
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()

    if (bounds.width === 0 || bounds.height === 0) {
      return
    }

    const pointerPoint = transformPointToPage(
      {
        x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
        y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
      },
      pageRotation,
    )

    setDraftSelection((currentSelection) =>
      currentSelection
        ? {
            ...currentSelection,
            currentX: pointerPoint.x,
            currentY: pointerPoint.y,
          }
        : null,
    )
  }

  function handleAnnotationPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!draftSelection) {
      return
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    const normalizedRect = normalizeDraftSelection(draftSelection)
    setDraftSelection(null)

    if (normalizedRect.width < 0.015 || normalizedRect.height < 0.012) {
      return
    }

    const nextAnnotationId = createAnnotationId()

    setAnnotations((currentAnnotations) =>
      getSortedAnnotations([
        ...currentAnnotations,
        {
          id: nextAnnotationId,
          pageNumber: currentPage,
          color: selectedHighlightColor,
          text: '',
          updatedAt: new Date().toISOString(),
          rect: normalizedRect,
        },
      ]),
    )
    setSelectedAnnotationId(nextAnnotationId)
    setDraftRevision((currentRevision) => currentRevision + 1)
  }

  function handleAnnotationTextChange(nextText: string) {
    if (!selectedAnnotation || nextText === selectedAnnotation.text) {
      return
    }

    setAnnotations((currentAnnotations) =>
      currentAnnotations.map((annotation) =>
        annotation.id === selectedAnnotation.id
          ? {
              ...annotation,
              text: nextText,
              updatedAt: new Date().toISOString(),
            }
          : annotation,
      ),
    )
    setDraftRevision((currentRevision) => currentRevision + 1)
  }

  function handleSelectedAnnotationColorChange(nextColor: HighlightColor) {
    if (!selectedAnnotation || selectedAnnotation.color === nextColor) {
      return
    }

    setAnnotations((currentAnnotations) =>
      currentAnnotations.map((annotation) =>
        annotation.id === selectedAnnotation.id
          ? {
              ...annotation,
              color: nextColor,
              updatedAt: new Date().toISOString(),
            }
          : annotation,
      ),
    )
    setDraftRevision((currentRevision) => currentRevision + 1)
  }

  function handleDeleteSelectedAnnotation() {
    if (!selectedAnnotation) {
      return
    }

    setAnnotations((currentAnnotations) =>
      currentAnnotations.filter((annotation) => annotation.id !== selectedAnnotation.id),
    )
    setSelectedAnnotationId(null)
    setDraftRevision((currentRevision) => currentRevision + 1)
  }

  async function persistDraft(mode: 'manual' | 'auto') {
    const desktopApi = window.desktopApi
    const snapshot = latestDraftSnapshotRef.current

    if (!desktopApi || !snapshot.activeDocument) {
      return false
    }

    if (isPersistingDraftRef.current) {
      pendingPersistModeRef.current =
        pendingPersistModeRef.current === 'manual' || mode === 'manual'
          ? 'manual'
          : 'auto'
      return false
    }

    setErrorMessage(null)
    isPersistingDraftRef.current = true

    if (mode === 'manual') {
      setIsSavingDraft(true)
    } else {
      setIsAutosaving(true)
    }

    const revisionAtStart = snapshot.draftRevision

    try {
      const result = await desktopApi.saveDraft({
        pdfPath: snapshot.activeDocument.pdfPath,
        pageCount: snapshot.activeDocument.pageCount,
        notes: snapshot.sortedNotes,
        annotations: snapshot.sortedAnnotations,
      })

      setLastSavedAt(result.updatedAt)
      setLastSavedRevision((currentRevision) => Math.max(currentRevision, revisionAtStart))
      return true
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to save the note draft.',
      )
      return false
    } finally {
      isPersistingDraftRef.current = false

      if (mode === 'manual') {
        setIsSavingDraft(false)
      } else {
        setIsAutosaving(false)
      }

      const queuedMode = pendingPersistModeRef.current
      pendingPersistModeRef.current = null

      if (
        queuedMode &&
        (queuedMode === 'manual' ||
          latestDraftSnapshotRef.current.draftRevision !==
            latestDraftSnapshotRef.current.lastSavedRevision)
      ) {
        void persistDraft(queuedMode)
      }
    }
  }

  async function handleSaveDraft() {
    await persistDraft('manual')
  }

  async function handleExportPdf() {
    if (!window.desktopApi || !activeDocument) {
      return
    }

    setErrorMessage(null)
    setIsExportingPdf(true)

    try {
      const result = await window.desktopApi.exportAnnotatedPdf({
        pdfPath: activeDocument.pdfPath,
        notes: sortedNotes,
        annotations: sortedAnnotations,
      })

      if (result) {
        setLastExportPath(result.outputPath)
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to export the annotated PDF.',
      )
    } finally {
      setIsExportingPdf(false)
    }
  }

  async function handleOpenRecentDocument(document: RecentDocument) {
    setErrorMessage(null)
    setIsLoadingDocument(true)

    try {
      await openDocumentFromPath(document.pdfPath, {
        page: document.lastPage,
        zoom: document.zoom,
      })
      setRestoredDocumentPath(null)
    } finally {
      setIsLoadingDocument(false)
    }
  }

  async function togglePdfFocusMode() {
    const nextFocusMode = !isPdfFocusMode

    setIsPdfFocusMode(nextFocusMode)

    if (!nextFocusMode) {
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen()
        } catch {
          setIsPdfFocusMode(false)
        }
      }

      return
    }

    if (shellRef.current?.requestFullscreen) {
      try {
        await shellRef.current.requestFullscreen()
      } catch {
        // Fall back to in-app focus mode when fullscreen is unavailable.
      }
    }
  }

  return (
    <div ref={shellRef} className={shellClassName}>
      <header className="hero-bar">
        <div className="hero-brand">
          <p className="eyebrow">provided by DOZ</p>
          <h1>PDF Notebook</h1>
        </div>

        <div className="hero-actions">
          <button
            type="button"
            className="primary-button"
            onClick={() => void handleOpenPdf()}
            disabled={isLoadingDocument}
          >
            {isLoadingDocument ? <LoaderCircle className="spin" /> : <FileUp />}
            {isLoadingDocument ? 'Opening...' : 'Open PDF'}
          </button>

          <button
            type="button"
            className="secondary-button"
            onClick={() => void handleSaveDraft()}
            disabled={!activeDocument || isSavingDraft || isAutosaving}
          >
            {isSavingDraft || isAutosaving ? <LoaderCircle className="spin" /> : <Save />}
            {isSavingDraft ? 'Saving draft...' : isAutosaving ? 'Autosaving...' : 'Save draft'}
          </button>

          <button
            type="button"
            className="secondary-button"
            onClick={() => void handleExportPdf()}
            disabled={!activeDocument || isExportingPdf}
          >
            {isExportingPdf ? <LoaderCircle className="spin" /> : <FileDown />}
            {isExportingPdf ? 'Exporting...' : 'Export annotated PDF'}
          </button>
        </div>

        <p className="hero-copy">
          Open a PDF, lay highlight regions directly over the page, keep a reusable draft beside the source file, and come back to the same document state on the next launch.
        </p>
      </header>

      <main className={workspaceClassName}>
        <aside className={`sidebar card ${isSessionPanelCollapsed ? 'panel-collapsed' : ''}`}>
          <div className="panel-header">
            <div className="section-heading panel-heading">
              <span>Session</span>
              {!isSessionPanelCollapsed ? (
                <span className={`status-pill ${draftStatusClass}`}>{draftStatus}</span>
              ) : null}
            </div>

            <button
              type="button"
              className="icon-button panel-toggle"
              aria-label={
                isSessionPanelCollapsed ? 'Expand session panel' : 'Collapse session panel'
              }
              aria-expanded={!isSessionPanelCollapsed}
              onClick={() => setIsSessionPanelCollapsed((currentState) => !currentState)}
            >
              {isSessionPanelCollapsed ? <ChevronRight /> : <ChevronLeft />}
            </button>
          </div>

          {isSessionPanelCollapsed ? (
            <button
              type="button"
              className="panel-collapsed-preview"
              onClick={() => setIsSessionPanelCollapsed(false)}
            >
              <div className="panel-collapsed-icon">
                <FileText />
              </div>
              <span className="panel-collapsed-title">Session</span>
              <strong className="panel-collapsed-value">
                {activeDocument ? activeDocument.pageCount : recentDocuments.length}
              </strong>
              <small className="panel-collapsed-note">
                {activeDocument ? 'pages' : 'recent'}
              </small>
            </button>
          ) : (
            <div className="panel-content">
              <div className="document-summary">
                <div>
                  <h2>{activeDocument?.fileName ?? 'No PDF loaded'}</h2>
                  <p>
                    {activeDocument
                      ? `${activeDocument.pageCount} pages • Draft: ${getFileLeafName(activeDocument.draftPath)}`
                      : 'Select a PDF file to start a note session.'}
                  </p>
                </div>
              </div>

              <div className="stats-grid">
                <article>
                  <span>Pages with highlights</span>
                  <strong>{pageActivity.length}</strong>
                </article>
                <article>
                  <span>Inline highlights</span>
                  <strong>{sortedAnnotations.length}</strong>
                </article>
                <article>
                  <span>Zoom</span>
                  <strong>{Math.round(zoom * 100)}%</strong>
                </article>
                <article>
                  <span>Last draft save</span>
                  <strong>{formatTimestamp(lastSavedAt)}</strong>
                </article>
              </div>

              <div className="section-heading">
                <span>Recent PDFs</span>
                <span>{recentDocuments.length}</span>
              </div>

              <div className="recent-list">
                {recentDocuments.length === 0 ? (
                  <div className="empty-index">
                    <History />
                    <p>Your recent reading sessions appear here.</p>
                  </div>
                ) : (
                  recentDocuments.map((document) => (
                    <button
                      key={document.pdfPath}
                      type="button"
                      className={`recent-item ${document.pdfPath === activeDocument?.pdfPath ? 'active' : ''}`}
                      onClick={() => void handleOpenRecentDocument(document)}
                      disabled={isLoadingDocument}
                    >
                      <strong>{document.fileName}</strong>
                      <span>
                        Page {document.lastPage} • {Math.round(document.zoom * 100)}%
                      </span>
                      <small>{formatTimestamp(document.lastOpenedAt)}</small>
                    </button>
                  ))
                )}
              </div>

              <div className="section-heading">
                <span>Page index</span>
                <span>{pageActivity.length} active pages</span>
              </div>

              <div className="note-index">
                {pageActivity.length === 0 ? (
                  <div className="empty-index">
                    <Highlighter />
                    <p>Highlighted pages appear here as soon as you mark the PDF.</p>
                  </div>
                ) : (
                  pageActivity.map((entry) => (
                    <button
                      key={entry.pageNumber}
                      type="button"
                      className={`note-index-item ${entry.pageNumber === currentPage ? 'active' : ''}`}
                      onClick={() => goToPage(entry.pageNumber)}
                    >
                      <span>Page {entry.pageNumber}</span>
                      <strong>
                        {entry.notePreview ?? `${entry.annotationCount} highlight${entry.annotationCount === 1 ? '' : 's'}`}
                      </strong>
                      <small className="page-activity-meta">
                        {entry.annotationCount > 0
                          ? `${entry.annotationCount} highlight${entry.annotationCount === 1 ? '' : 's'}`
                          : 'Page note only'}
                      </small>
                    </button>
                  ))
                )}
              </div>

              {isRestoringSession && !activeDocument ? (
                <p className="support-copy">Restoring the last reading session...</p>
              ) : null}

              {restoredDocumentPath && restoredDocumentPath === activeDocument?.pdfPath ? (
                <p className="support-copy">Session restored from your previous launch.</p>
              ) : null}

              {lastExportPath ? (
                <p className="support-copy">Latest export: {getFileLeafName(lastExportPath)}</p>
              ) : null}
            </div>
          )}
        </aside>

        <section className="viewer card">
          {activeDocument ? (
            <>
              <div className={`viewer-toolbar ${isViewerToolbarCollapsed ? 'viewer-toolbar--collapsed' : ''}`}>
                {isViewerToolbarCollapsed ? (
                  <div className="viewer-toolbar-collapsed-row">
                    <div className="viewer-toolbar-collapsed-nav">
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage <= 1}
                      >
                        <ChevronLeft />
                      </button>

                      <form className="page-form page-form--collapsed" onSubmit={handlePageFieldSubmit}>
                        <label htmlFor="page-field">Page</label>
                        <input
                          id="page-field"
                          inputMode="numeric"
                          value={pageField}
                          onChange={(event) => setPageField(event.target.value)}
                        />
                        <span>of {activeDocument.pageCount}</span>
                      </form>

                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={currentPage >= activeDocument.pageCount}
                      >
                        <ChevronRight />
                      </button>
                    </div>

                    <button
                      type="button"
                      className="viewer-toolbar-preview viewer-toolbar-preview--compact"
                      onClick={() => setIsViewerToolbarCollapsed(false)}
                    >
                      <strong>{`Page ${currentPage} of ${activeDocument.pageCount}`}</strong>
                      <small className="viewer-toolbar-preview-meta">
                        <span>{viewportModeSummary}</span>
                        <span>{pageRotationLabel}</span>
                        <span>{isHighlightMode ? 'Highlight on' : 'Browse mode'}</span>
                      </small>
                    </button>

                    <div className="viewer-toolbar-collapsed-actions">
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={isPdfFocusMode ? 'Exit full screen PDF focus' : 'Enter full screen PDF focus'}
                        onClick={() => void togglePdfFocusMode()}
                      >
                        {isPdfFocusMode ? <Minimize2 /> : <Maximize2 />}
                      </button>

                      <button
                        type="button"
                        className="icon-button panel-toggle"
                        aria-label="Expand viewer controls"
                        aria-expanded={false}
                        onClick={() => setIsViewerToolbarCollapsed(false)}
                      >
                        <ChevronDown />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="viewer-toolbar-content">
                    <div className="viewer-toolbar-row viewer-toolbar-row--main">
                      <div className="viewer-controls viewer-controls--nav">
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => goToPage(currentPage - 1)}
                          disabled={currentPage <= 1}
                        >
                          <ChevronLeft />
                        </button>

                        <form className="page-form" onSubmit={handlePageFieldSubmit}>
                          <label htmlFor="page-field">Page</label>
                          <input
                            id="page-field"
                            inputMode="numeric"
                            value={pageField}
                            onChange={(event) => setPageField(event.target.value)}
                          />
                          <span>of {activeDocument.pageCount}</span>
                        </form>

                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => goToPage(currentPage + 1)}
                          disabled={currentPage >= activeDocument.pageCount}
                        >
                          <ChevronRight />
                        </button>

                        <span className="viewer-toolbar-pill">
                          {`Page ${currentPage} of ${activeDocument.pageCount}`}
                        </span>
                      </div>

                      <div className="viewer-controls viewer-controls--actions">
                        <button
                          type="button"
                          className={`secondary-button toolbar-toggle ${isHighlightMode ? 'active' : ''}`}
                          onClick={() => setIsHighlightMode((currentMode) => !currentMode)}
                          disabled={!activeDocument}
                        >
                          <Highlighter />
                          {isHighlightMode ? 'Highlight mode on' : 'Highlight mode'}
                        </button>

                        <HighlightColorPicker
                          label="Highlight color"
                          selectedColor={selectedHighlightColor}
                          onSelectColor={setSelectedHighlightColor}
                          compact
                        />

                        <div className="viewer-toolbar-segment viewer-toolbar-segment--compact">
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => handleZoomChange(zoom - 0.1)}
                            disabled={zoom <= MIN_ZOOM}
                            aria-label="Zoom out"
                          >
                            <ZoomOut />
                          </button>

                          <span className="zoom-label">{Math.round(zoom * 100)}%</span>

                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => handleZoomChange(zoom + 0.1)}
                            disabled={zoom >= MAX_ZOOM}
                            aria-label="Zoom in"
                          >
                            <ZoomIn />
                          </button>
                        </div>

                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => void togglePdfFocusMode()}
                        >
                          {isPdfFocusMode ? <Minimize2 /> : <Maximize2 />}
                          {isPdfFocusMode ? 'Exit full screen' : 'Full screen PDF'}
                        </button>

                        <button
                          type="button"
                          className="icon-button panel-toggle"
                          aria-label="Collapse viewer controls"
                          aria-expanded={true}
                          onClick={() => setIsViewerToolbarCollapsed(true)}
                        >
                          <ChevronUp />
                        </button>
                      </div>
                    </div>

                    <div className="viewer-toolbar-row viewer-toolbar-row--secondary">
                      <div className="viewer-toolbar-meta">
                        <div className="viewer-toolbar-segment" role="group" aria-label="Page viewport mode">
                          <span className="viewer-toolbar-label">Viewport</span>
                          <div className="viewport-tool-options">
                            {PAGE_VIEWPORT_MODES.map((viewportMode) => (
                              <button
                                key={viewportMode.value}
                                type="button"
                                className={`viewport-tool-button ${viewportMode.value === pageViewportMode ? 'active' : ''}`}
                                aria-pressed={viewportMode.value === pageViewportMode}
                                onClick={() => handleViewportModeChange(viewportMode.value)}
                                title={viewportMode.description}
                              >
                                {viewportMode.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="viewer-toolbar-segment viewer-toolbar-segment--wrap" role="group" aria-label="Page rotation">
                          <span className="viewer-toolbar-label">Rotate</span>
                          <div className="viewport-tool-options viewport-tool-options--compact">
                            <button
                              type="button"
                              className={`viewport-tool-button ${pageRotation === 0 ? 'active' : ''}`}
                              aria-pressed={pageRotation === 0}
                              onClick={() => handlePageRotationChange(0)}
                            >
                              Upright
                            </button>

                            <button
                              type="button"
                              className="viewport-tool-button"
                              onClick={() => handleRotatePage('left')}
                            >
                              Rotate Left
                            </button>

                            <button
                              type="button"
                              className="viewport-tool-button"
                              onClick={() => handleRotatePage('right')}
                            >
                              Rotate Right
                            </button>
                          </div>
                        </div>
                      </div>

                      <span className="viewport-status viewer-toolbar-pill viewer-toolbar-pill--subtle">
                        {viewportModeSummary} • {pageRotationLabel}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {!isViewerToolbarCollapsed && isHighlightMode ? (
                <p className="viewer-hint">
                  Drag across the page to create a highlight region, then write the attached note in the right panel.
                </p>
              ) : null}

              <div
                ref={viewerStageRef}
                className={`viewer-stage ${pageViewportMode === 'extend-horizontal' ? 'viewer-stage--extend-horizontal' : ''}`}
              >
                {isPdfFocusMode ? (
                  <div className="focus-mode-overlay">
                    <div className="focus-mode-controls">
                      <button
                        type="button"
                        className={`secondary-button toolbar-toggle focus-mode-toggle ${isHighlightMode ? 'active' : ''}`}
                        onClick={() => setIsHighlightMode((currentMode) => !currentMode)}
                      >
                        <Highlighter />
                        {isHighlightMode ? 'Highlight mode on' : 'Highlight mode'}
                      </button>

                      <HighlightColorPicker
                        label="Highlight color"
                        selectedColor={selectedHighlightColor}
                        onSelectColor={setSelectedHighlightColor}
                        compact
                      />

                      <div
                        className="viewer-toolbar-segment viewer-toolbar-segment--compact"
                        role="group"
                        aria-label="Zoom controls"
                      >
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handleZoomChange(zoom - 0.1)}
                          disabled={zoom <= MIN_ZOOM}
                          aria-label="Zoom out"
                        >
                          <ZoomOut />
                        </button>

                        <span className="zoom-label">{Math.round(zoom * 100)}%</span>

                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handleZoomChange(zoom + 0.1)}
                          disabled={zoom >= MAX_ZOOM}
                          aria-label="Zoom in"
                        >
                          <ZoomIn />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="icon-button focus-mode-button"
                        aria-label="Exit full screen PDF focus"
                        onClick={() => void togglePdfFocusMode()}
                      >
                        <Minimize2 />
                      </button>
                    </div>

                    {showFocusAnnotationPanel ? (
                      <div className="focus-annotation-panel">
                        <div className="focus-annotation-header">
                          <div className="focus-annotation-title">
                            <span className="focus-annotation-kicker">Notes</span>
                            <strong>{`Page ${currentPage}`}</strong>
                          </div>
                          <span className="focus-annotation-count">
                            {currentPageAnnotations.length} mark{currentPageAnnotations.length === 1 ? '' : 's'}
                          </span>
                        </div>

                        {currentPageAnnotations.length === 0 ? (
                          <div className="focus-annotation-empty">
                            <Highlighter />
                            <p>
                              Drag on the page while highlight mode is enabled to create an annotation.
                            </p>
                          </div>
                        ) : (
                          <div className="annotation-list focus-annotation-list">
                            {currentPageAnnotations.map((annotation, index) => (
                              <button
                                key={annotation.id}
                                type="button"
                                className={`annotation-item ${annotation.id === selectedAnnotationId ? 'active' : ''}`}
                                onClick={() => {
                                  setSelectedAnnotationId(annotation.id)
                                  setIsHighlightMode(false)
                                }}
                              >
                                <span className="annotation-item-label">
                                  <span
                                    className="annotation-color-dot"
                                    style={{ backgroundColor: getHighlightColorTheme(annotation.color).accent }}
                                    aria-hidden={true}
                                  />
                                  Highlight {index + 1}
                                </span>
                                <strong>{summarizeAnnotation(annotation)}</strong>
                              </button>
                            ))}
                          </div>
                        )}

                        {selectedAnnotation ? (
                          <>
                            <div className="annotation-editor-header">
                              <label className="notes-label" htmlFor="focus-annotation-note-text">
                                Highlight {selectedAnnotationIndex} note
                              </label>
                              <button
                                type="button"
                                className="ghost-button"
                                onClick={handleDeleteSelectedAnnotation}
                              >
                                <Trash2 />
                                Delete
                              </button>
                            </div>
                            <HighlightColorPicker
                              label="Selected highlight color"
                              selectedColor={selectedAnnotation.color}
                              onSelectColor={handleSelectedAnnotationColorChange}
                              compact
                            />
                            <textarea
                              id="focus-annotation-note-text"
                              className="notes-editor annotation-editor focus-annotation-editor"
                              value={selectedAnnotation.text}
                              onChange={(event) => handleAnnotationTextChange(event.target.value)}
                              placeholder={`Attach a note to highlight ${selectedAnnotationIndex} on page ${currentPage}...`}
                            />
                          </>
                        ) : currentPageAnnotations.length > 0 ? (
                          <p className="support-copy focus-annotation-hint">
                            Select a highlight to edit or delete its note.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {isRenderingPage ? (
                  <div className="viewer-overlay">
                    <LoaderCircle className="spin" />
                    <p>Rendering page {currentPage}</p>
                  </div>
                ) : null}

                <div
                  ref={paperStackRef}
                  className={`paper-stack ${pageViewportMode === 'extend-horizontal' ? 'paper-stack--extend-horizontal' : ''}`}
                >
                  <div
                    className="canvas-frame"
                    style={
                      pageViewport.width > 0 && pageViewport.height > 0
                        ? {
                            width: `${pageViewport.width}px`,
                            height: `${pageViewport.height}px`,
                          }
                        : undefined
                    }
                  >
                    <canvas ref={canvasRef} aria-label={`Preview of page ${currentPage}`} />
                    <div
                      className={`annotation-layer ${isHighlightMode ? 'annotation-layer--draw' : ''}`}
                      onClick={(event) => {
                        if (event.target === event.currentTarget && !isHighlightMode) {
                          setSelectedAnnotationId(null)
                        }
                      }}
                      onPointerDown={handleAnnotationPointerDown}
                      onPointerMove={handleAnnotationPointerMove}
                      onPointerUp={handleAnnotationPointerUp}
                    >
                      {displayedAnnotations.map((annotation, index) => (
                        <button
                          key={annotation.id}
                          type="button"
                          className={`annotation-box ${annotation.id === selectedAnnotationId ? 'active' : ''}`}
                          style={{
                            ...annotation.colorStyle,
                            left: `${annotation.displayRect.x * 100}%`,
                            top: `${annotation.displayRect.y * 100}%`,
                            width: `${annotation.displayRect.width * 100}%`,
                            height: `${annotation.displayRect.height * 100}%`,
                          }}
                          onClick={(event) => {
                            event.stopPropagation()
                            setSelectedAnnotationId(annotation.id)
                            setIsHighlightMode(false)
                          }}
                        >
                          <span className="annotation-badge">{index + 1}</span>
                        </button>
                      ))}

                      {displayedDraftRect ? (
                        <div
                          className="annotation-draft"
                          style={{
                            ...displayedDraftColorStyle,
                            left: `${displayedDraftRect.x * 100}%`,
                            top: `${displayedDraftRect.y * 100}%`,
                            width: `${displayedDraftRect.width * 100}%`,
                            height: `${displayedDraftRect.height * 100}%`,
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="empty-viewer">
              <div className="empty-badge">PDF canvas</div>
              <h2>Start with a document</h2>
              <p>
                The viewer renders one page at a time for focused reading, while the
                side panels keep your note index and export actions in reach.
              </p>
            </div>
          )}
        </section>

        <aside className={`notes card ${isPageNotesPanelCollapsed ? 'panel-collapsed' : ''}`}>
          <div className="panel-header">
            <div className="section-heading panel-heading">
              <span>Notes</span>
              {!isPageNotesPanelCollapsed ? (
                <span>{activeDocument ? `Page ${currentPage}` : 'Waiting for PDF'}</span>
              ) : null}
            </div>

            <button
              type="button"
              className="icon-button panel-toggle"
              aria-label={
                isPageNotesPanelCollapsed
                  ? 'Expand notes panel'
                  : 'Collapse notes panel'
              }
              aria-expanded={!isPageNotesPanelCollapsed}
              onClick={() => setIsPageNotesPanelCollapsed((currentState) => !currentState)}
            >
              {isPageNotesPanelCollapsed ? <ChevronLeft /> : <ChevronRight />}
            </button>
          </div>

          {isPageNotesPanelCollapsed ? (
            <button
              type="button"
              className="panel-collapsed-preview"
              onClick={() => setIsPageNotesPanelCollapsed(false)}
            >
              <div className="panel-collapsed-icon">
                <Highlighter />
              </div>
              <span className="panel-collapsed-title">Notes</span>
              <strong className="panel-collapsed-value">
                {activeDocument ? `P${currentPage}` : '--'}
              </strong>
              <small className="panel-collapsed-note">
                {currentPageAnnotations.length} marks
              </small>
            </button>
          ) : activeDocument ? (
            <div className="panel-content">
              <div className="section-heading">
                <span>Highlights</span>
                <span>{currentPageAnnotations.length} on this page</span>
              </div>

              <HighlightColorPicker
                label="New highlight color"
                selectedColor={selectedHighlightColor}
                onSelectColor={setSelectedHighlightColor}
                compact
              />

              <div className="note-index">
                {currentPageAnnotations.length === 0 ? (
                  <div className="empty-index">
                    <Highlighter />
                    <p>No highlights yet on this page.</p>
                  </div>
                ) : (
                  currentPageAnnotations.map((annotation, index) => (
                    <button
                      key={annotation.id}
                      type="button"
                      className={`note-index-item ${annotation.id === selectedAnnotationId ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedAnnotationId(annotation.id)
                        setIsHighlightMode(false)
                      }}
                    >
                      <span className="annotation-item-label">
                        <span
                          className="annotation-color-dot"
                          style={{ backgroundColor: getHighlightColorTheme(annotation.color).accent }}
                          aria-hidden={true}
                        />
                        Highlight {index + 1}
                      </span>
                      <strong>{summarizeAnnotation(annotation)}</strong>
                    </button>
                  ))
                )}
              </div>

              {selectedAnnotation ? (
                <>
                  <div className="annotation-editor-header">
                    <label className="notes-label" htmlFor="annotation-note-text">
                      Highlight {selectedAnnotationIndex} note
                    </label>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={handleDeleteSelectedAnnotation}
                    >
                      <Trash2 />
                      Delete
                    </button>
                  </div>
                  <HighlightColorPicker
                    label="Selected highlight color"
                    selectedColor={selectedAnnotation.color}
                    onSelectColor={handleSelectedAnnotationColorChange}
                    compact
                  />
                  <textarea
                    id="annotation-note-text"
                    className="notes-editor annotation-editor"
                    value={selectedAnnotation.text}
                    onChange={(event) => handleAnnotationTextChange(event.target.value)}
                    placeholder={`Attach a note to highlight ${selectedAnnotationIndex} on page ${currentPage}...`}
                  />
                </>
              ) : (
                <p className="support-copy">
                  Select a highlight to attach or edit its note.
                </p>
              )}
            </div>
          ) : (
            <div className="empty-notes">
              <Highlighter />
              <h2>Notes stay aligned to pages</h2>
              <p>
                Open a PDF and this panel becomes the highlight workspace, where you can
                review, recolor, and annotate the marked regions on each page.
              </p>
            </div>
          )}
        </aside>
      </main>

      {errorMessage ? <div className="error-banner">{errorMessage}</div> : null}
    </div>
  )
}

export default App
