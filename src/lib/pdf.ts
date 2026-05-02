import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentProxy,
  type PDFPageProxy,
  type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerSource from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerSource

function getPdfWasmUrl() {
  return new URL('./pdfjs/wasm/', window.location.href).toString()
}

export async function loadPdfDocument(pdfData: Uint8Array) {
  return getDocument({
    data: pdfData,
    isImageDecoderSupported: false,
    isOffscreenCanvasSupported: false,
    useWorkerFetch: false,
    useSystemFonts: true,
    wasmUrl: getPdfWasmUrl(),
  }).promise as Promise<PDFDocumentProxy>
}

export function renderPdfPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  options: {
    scale: number
    rotation?: number
  },
) {
  const { scale, rotation } = options
  const devicePixelRatio = window.devicePixelRatio || 1
  const viewport = page.getViewport({ scale, rotation })
  const outputViewport = page.getViewport({
    scale: scale * devicePixelRatio,
    rotation,
  })
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Canvas rendering is unavailable in this environment.')
  }

  canvas.width = Math.floor(outputViewport.width)
  canvas.height = Math.floor(outputViewport.height)
  canvas.style.width = `${Math.floor(viewport.width)}px`
  canvas.style.height = `${Math.floor(viewport.height)}px`

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)

  return {
    task: page.render({
      canvas: null,
      canvasContext: context,
      viewport: outputViewport,
    }) as RenderTask,
    viewport,
  }
}

export function isPdfRenderCancellation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'RenderingCancelledException'
  )
}