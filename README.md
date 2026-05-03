# PDF Notebook

PDF Notebook is a desktop PDF reading, highlighting, and note-taking app built with Electron, React, TypeScript, and Vite.

It is designed for a local desktop workflow:

- open a PDF from disk
- read it page by page with zoom controls
- create inline highlight regions directly on the page
- attach notes to pages and individual highlights
- autosave your draft beside the source PDF
- export a separate annotated PDF copy with a notes appendix

Note: the user-facing app name is PDF Notebook. Some internal package metadata and compatibility file names still use the older Margin Note identifier.

## Features

- Native file picker for opening local PDF files
- Page navigation and zoom while reading
- Page-specific notes stored with the current document draft
- Drag-to-highlight annotations placed on top of the rendered PDF page
- Highlight note text for inline annotations
- Multiple persisted highlight colors: amber, blue, green, and rose
- Autosave for notes and annotations while you work
- Recent document history and last-session restore
- Annotated PDF export to a separate output file

## Tech Stack

- Electron for the desktop shell and filesystem access
- React for the renderer UI
- TypeScript across renderer and desktop code
- Vite for local development and renderer bundling
- pdfjs-dist for PDF loading and rendering
- pdf-lib for PDF export with annotation overlays and appendix pages
- electron-builder for packaging the desktop app

## Requirements

- Node.js with npm available in your shell
- A local PDF file to open in the app

## Getting Started

Install dependencies:

```bash
npm install
```

Start the app in development mode:

```bash
npm run dev
```

This starts the Vite renderer dev server and then launches Electron once the renderer is ready.

## How To Use The App

1. Start the app with `npm run dev` or launch a packaged build.
2. Open a local PDF through the app's file picker.
3. Move through the document with the page navigation controls.
4. Adjust zoom as needed while reviewing each page.
5. Write page-level notes in the notes pane.
6. Create a highlight by dragging over an area on the rendered page.
7. Choose a highlight color and add note text for that annotation.
8. Continue working; drafts are autosaved beside the source PDF.
9. Export an annotated PDF when you want a shareable output.

## Saved Files And Persistence

PDF Notebook writes two kinds of data:

- Draft notes are saved next to the source PDF as `filename.notes.json`.
- Exported annotated copies are written next to the source PDF as `filename.annotated.pdf`.

The draft JSON stores:

- page notes
- inline highlight geometry
- highlight color
- highlight note text
- basic source document metadata

Session state is stored in Electron user data so the app can remember:

- recently opened PDFs
- the last opened document
- the last viewed page
- the previous zoom level
- panel collapse state

Export never mutates the original PDF. A separate annotated copy is always created.

## Development Commands

Install dependencies:

```bash
npm install
```

Run the renderer and Electron shell for development:

```bash
npm run dev
```

Build both the renderer and Electron entry points:

```bash
npm run build
```

Build only the renderer:

```bash
npm run build:renderer
```

Build only the Electron main and preload scripts:

```bash
npm run build:electron
```

Run ESLint across the project:

```bash
npm run lint
```

Run the Electron smoke test against a local PDF:

```bash
npm run smoke:test -- "C:\path\to\file.pdf"
```

Create a packaged desktop build:

```bash
npm run dist
```

## Build And Packaging Notes

- `npm run build` outputs the renderer bundle and compiled Electron files used by the desktop shell.
- `npm run dist` runs the build first and then packages the app with electron-builder.
- The current packaging configuration targets Windows with an NSIS installer.
- Packaged output is written to the `release/` directory.

## Project Layout

- `electron/main.ts`: Electron window lifecycle, native dialogs, draft persistence, session persistence, and PDF export
- `electron/preload.ts`: safe bridge exposed to the renderer as `window.desktopApi`
- `src/App.tsx`: main reading, annotation, and note-taking workflow
- `src/lib/pdf.ts`: PDF.js document loading and page rendering helpers
- `src/lib/desktop-api.ts`: shared renderer-side API types and wrappers
- `scripts/electron-smoke-test.cjs`: smoke test entry for launching Electron against a local PDF

## PDF Rendering Notes

- The app uses `pdfjs-dist` for rendering and includes decoder assets under `public/pdfjs/wasm`.
- Those assets are required for some scanned or image-heavy PDFs that rely on PDF.js decoder support.

## Current Workflow Summary

PDF Notebook currently focuses on a desktop-first editing flow where your working draft stays beside the PDF, your last session is restored automatically, and exported annotations are written into a separate PDF copy with an appendix for readable notes.

## License

This project is licensed under the MIT License. See the `LICENSE` file for the full text.
