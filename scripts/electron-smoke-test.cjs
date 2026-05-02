const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { _electron: electron } = require('playwright')
const electronBinary = require('electron')

const repoRoot = path.resolve(__dirname, '..')
const artifactRoot = path.join(repoRoot, 'test-artifacts', 'smoke')
const appDataRoot = path.join(artifactRoot, 'appdata')
const AUTOSAVE_WAIT_MS = 2500

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function backupFile(filePath) {
  if (!(await pathExists(filePath))) {
    return null
  }

  const backupPath = `${filePath}.copilot-smoke-backup`
  await fs.copyFile(filePath, backupPath)
  return backupPath
}

async function restoreFile(filePath, backupPath) {
  if (!backupPath) {
    await fs.rm(filePath, { force: true })
    return
  }

  await fs.copyFile(backupPath, filePath)
  await fs.rm(backupPath, { force: true })
}

async function waitFor(condition, timeoutMs, label) {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    const result = await condition()

    if (result) {
      return result
    }

    await sleep(100)
  }

  throw new Error(`Timed out waiting for ${label}`)
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'))
}

async function extractPdfText(pdfPath) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const standardFontDataUrl = `${pathToFileURL(
    path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts'),
  ).href}/`
  const data = await fs.readFile(pdfPath)
  const document = await pdfjs.getDocument({
    data: new Uint8Array(data),
    disableWorker: true,
    standardFontDataUrl,
    useSystemFonts: true,
  }).promise
  const pages = []

  for (let index = 1; index <= document.numPages; index += 1) {
    const page = await document.getPage(index)
    const textContent = await page.getTextContent()
    pages.push(textContent.items.map((item) => item.str).join(' '))
  }

  return {
    pageCount: document.numPages,
    text: pages.join('\n'),
  }
}

async function launchApp({ pdfPath, exportPath, pageErrors, consoleErrors }) {
  const electronApp = await electron.launch({
    executablePath: electronBinary,
    args: [repoRoot],
    env: {
      ...process.env,
      APPDATA: appDataRoot,
      LOCALAPPDATA: appDataRoot,
      MARGIN_NOTE_FORCE_DIST: '1',
    },
  })

  await electronApp.evaluate(
    async ({ dialog }, values) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [values.pdfPath],
      })

      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: values.exportPath,
      })
    },
    { pdfPath, exportPath },
  )

  const page = await electronApp.firstWindow()
  page.on('pageerror', (error) => {
    pageErrors.push(error.message)
  })
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  })

  await page.waitForLoadState('domcontentloaded')
  await page.waitForSelector('h1')

  return { electronApp, page }
}

async function openDocument(page, fileName) {
  await page.getByRole('button', { name: 'Open PDF' }).click()
  await page.locator('.document-summary h2').filter({ hasText: fileName }).waitFor()
  await page.locator('.paper-stack canvas').waitFor()
  await page.locator('.viewer-overlay').waitFor({ state: 'hidden' }).catch(() => {})
  await sleep(600)
}

async function createHighlight(page) {
  await page.getByRole('button', { name: 'Highlight mode' }).click()
  const layer = page.locator('.annotation-layer')
  await layer.waitFor()
  const box = await layer.boundingBox()

  assert(box, 'Expected annotation layer bounds to exist')

  await page.mouse.move(box.x + box.width * 0.26, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.32, {
    steps: 12,
  })
  await page.mouse.up()

  await page.locator('.annotation-item').waitFor()
}

async function waitForPageActivity(page, pageNumber) {
  await page.locator('.note-index-item').filter({ hasText: `Page ${pageNumber}` }).waitFor()
}

async function assertCanvasHasVisibleContent(page) {
  const stats = await page.locator('.paper-stack canvas').evaluate((canvas) => {
    const context = canvas.getContext('2d', { willReadFrequently: true })

    if (!context) {
      return { ok: false, reason: 'Canvas context unavailable.' }
    }

    if (canvas.width === 0 || canvas.height === 0) {
      return { ok: false, reason: 'Canvas has no rendered size.' }
    }

    const sampleWidth = Math.min(canvas.width, 480)
    const sampleHeight = Math.min(canvas.height, 640)
    const strideX = Math.max(1, Math.floor(sampleWidth / 80))
    const strideY = Math.max(1, Math.floor(sampleHeight / 100))
    const imageData = context.getImageData(0, 0, sampleWidth, sampleHeight).data
    let nonWhitePixels = 0
    let sampledPixels = 0

    for (let y = 0; y < sampleHeight; y += strideY) {
      for (let x = 0; x < sampleWidth; x += strideX) {
        const index = (y * sampleWidth + x) * 4
        const red = imageData[index]
        const green = imageData[index + 1]
        const blue = imageData[index + 2]
        const alpha = imageData[index + 3]

        sampledPixels += 1

        if (alpha > 0 && (red < 245 || green < 245 || blue < 245)) {
          nonWhitePixels += 1
        }
      }
    }

    return {
      ok: nonWhitePixels > 20,
      nonWhitePixels,
      sampledPixels,
      sampleWidth,
      sampleHeight,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
    }
  })

  if (!stats.ok) {
    await fs.mkdir(artifactRoot, { recursive: true })
    await page.screenshot({
      path: path.join(artifactRoot, 'blank-render-debug.png'),
      fullPage: true,
    })
  }

  assert.ok(
    stats.ok,
    `Expected the rendered PDF canvas to contain visible content, got ${JSON.stringify(stats)}`,
  )
}

async function getRendererState(page) {
  return page.evaluate(() => window.__marginNoteTestState ?? null)
}

async function replaceText(locator, text) {
  await locator.click()
  await locator.press('Control+A')
  await locator.pressSequentially(text, { delay: 12 })
  await waitFor(async () => (await locator.inputValue()) === text, 4000, 'typed text to settle')
  await locator.blur()
  await sleep(120)
}

async function goToPage(page, pageNumber) {
  const pageField = page.locator('#page-field')
  await pageField.fill(String(pageNumber))
  await pageField.press('Enter')
  await waitFor(
    async () =>
      ((await page.locator('label[for="page-note-text"]').textContent()) ?? '').includes(
        `Page summary for page ${pageNumber}`,
      ),
    4000,
    `page note label to update to page ${pageNumber}`,
  )
}

async function runWorkflow({ pdfPath, draftPath, exportPath }) {
  const fileName = path.basename(pdfPath)
  const pageErrors = []
  const consoleErrors = []

  const firstRun = await launchApp({ pdfPath, exportPath, pageErrors, consoleErrors })

  try {
    const { page } = firstRun

    await openDocument(page, fileName)
    await assertCanvasHasVisibleContent(page)

    await replaceText(
      page.locator('#page-note-text'),
      'Page 1 smoke test note: verify opening, autosave, and export summary.',
    )
    await waitForPageActivity(page, 1)
    await waitFor(
      async () => {
        const state = await getRendererState(page)
        return state?.notesByPage?.[1]?.text?.includes('Page 1 smoke test note') ? state : null
      },
      4000,
      'page 1 note to exist in renderer state',
    )

    await createHighlight(page)

    await replaceText(
      page.locator('#annotation-note-text'),
      'Highlight note: inspect highlighted voltage-regulation section.',
    )
    await page
      .locator('.annotation-item')
      .filter({ hasText: 'Highlight note: inspect highlighted voltage-regulation section.' })
      .waitFor()
    await waitFor(
      async () => {
        const state = await getRendererState(page)
        return state?.notesByPage?.[1]?.text?.includes('Page 1 smoke test note') ? state : null
      },
      4000,
      'page 1 note to remain after highlight note entry',
    )

    const zoomInButton = page
      .locator('.viewer-toolbar .viewer-controls')
      .nth(1)
      .locator('.icon-button')
      .nth(1)
    await zoomInButton.click()
    await waitFor(
      async () => (await page.locator('.zoom-label').textContent())?.includes('124') ?? false,
      4000,
      'zoom label to update',
    )

    await goToPage(page, 2)
    await waitFor(
      async () => {
        const state = await getRendererState(page)
        return state?.notesByPage?.[1]?.text?.includes('Page 1 smoke test note') ? state : null
      },
      4000,
      'page 1 note to survive page navigation',
    )
    await replaceText(
      page.locator('#page-note-text'),
      'Page 2 smoke test note: verify page navigation and manual save.',
    )
    await waitForPageActivity(page, 2)
    await waitFor(
      async () => {
        const state = await getRendererState(page)
        return state?.notesByPage?.[1]?.text?.includes('Page 1 smoke test note') &&
          state?.notesByPage?.[2]?.text?.includes('Page 2 smoke test note')
          ? state
          : null
      },
      4000,
      'both page notes to exist in renderer state',
    )

    await waitFor(async () => await pathExists(draftPath), AUTOSAVE_WAIT_MS, 'autosaved draft file')

    let autosavedDraft

    try {
      autosavedDraft = await waitFor(
        async () => {
          if (!(await pathExists(draftPath))) {
            return null
          }

          const draft = await readJson(draftPath)
          const noteTexts = draft.notes.map((note) => note.text)
          const annotationTexts = draft.annotations.map((annotation) => annotation.text)

          return noteTexts.some((text) => text.includes('Page 1 smoke test note')) &&
            noteTexts.some((text) => text.includes('Page 2 smoke test note')) &&
            annotationTexts.some((text) => text.includes('Highlight note'))
            ? draft
            : null
        },
        5000,
        'draft contents to include notes and highlights',
      )
    } catch (error) {
      const latestDraft = (await pathExists(draftPath)) ? await readJson(draftPath) : null
      const latestRendererState = await page.evaluate(() => window.__marginNoteTestState ?? null)
      throw new Error(
        `${error.message}\nLatest draft payload:\n${JSON.stringify(latestDraft, null, 2)}\nLatest renderer state:\n${JSON.stringify(latestRendererState, null, 2)}`,
      )
    }

    assert.equal(autosavedDraft.annotations.length, 1)

    await replaceText(
      page.locator('#page-note-text'),
      'Page 2 smoke test note: verify page navigation and manual save. Manual save confirmed.',
    )
    await page.getByRole('button', { name: 'Save draft' }).click()

    const savedDraft = await waitFor(
      async () => {
        const draft = await readJson(draftPath)
        return draft.notes.some((note) => note.text.includes('Manual save confirmed'))
          ? draft
          : null
      },
      5000,
      'manual save to update the draft file',
    )

    assert.equal(savedDraft.notes.length, 2)

    await page.getByRole('button', { name: 'Export annotated PDF' }).click()
    await waitFor(async () => await pathExists(exportPath), 5000, 'exported PDF file')

    const originalPdf = await extractPdfText(pdfPath)
    const exportedPdf = await extractPdfText(exportPath)

    assert.ok(exportedPdf.pageCount > originalPdf.pageCount)
    assert.match(exportedPdf.text, /Page 1 smoke test note/i)
    assert.match(exportedPdf.text, /Highlight note: inspect highlighted voltage-regulation section/i)

    await sleep(700)
  } finally {
    await firstRun.electronApp.close()
  }

  const secondRun = await launchApp({ pdfPath, exportPath, pageErrors, consoleErrors })

  try {
    const { page } = secondRun

    await page.locator('.document-summary h2').filter({ hasText: fileName }).waitFor()
    await page.locator('.recent-item').filter({ hasText: fileName }).first().waitFor()

    assert.equal(await page.locator('#page-field').inputValue(), '2')
    assert.match((await page.locator('.zoom-label').textContent()) ?? '', /124%/)
    assert.match(await page.locator('#page-note-text').inputValue(), /Manual save confirmed/)

    await goToPage(page, 1)
    await page.locator('.annotation-item').waitFor()
    await page.locator('.annotation-item').first().click()
    assert.match(
      await page.locator('#annotation-note-text').inputValue(),
      /Highlight note: inspect highlighted voltage-regulation section/,
    )
  } finally {
    await secondRun.electronApp.close()
  }

  if (pageErrors.length > 0) {
    throw new Error(`Renderer page errors detected:\n${pageErrors.join('\n')}`)
  }

  if (consoleErrors.length > 0) {
    throw new Error(`Renderer console errors detected:\n${consoleErrors.join('\n')}`)
  }
}

async function main() {
  const pdfPath = process.argv[2]

  if (!pdfPath) {
    throw new Error('Usage: npm run smoke:test -- "C:\\\\path\\\\to\\\\file.pdf"')
  }

  const baseName = path.basename(pdfPath, path.extname(pdfPath))
  const draftPath = path.join(path.dirname(pdfPath), `${baseName}.notes.json`)
  const exportPath = path.join(artifactRoot, `${baseName}.smoke.annotated.pdf`)
  const draftBackupPath = await backupFile(draftPath)

  await fs.mkdir(artifactRoot, { recursive: true })
  await fs.rm(exportPath, { force: true })
  await fs.rm(appDataRoot, { recursive: true, force: true })

  try {
    await runWorkflow({ pdfPath, draftPath, exportPath })
    console.log(`Smoke test passed for ${pdfPath}`)
    console.log(`Export written to ${exportPath}`)
  } finally {
    await restoreFile(draftPath, draftBackupPath)
    await fs.rm(appDataRoot, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})