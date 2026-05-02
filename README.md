# Margin Note

Margin Note is a desktop PDF reading and note-taking application built with Electron, React, TypeScript, and Vite.

The current implementation supports:

- Opening local PDF files through a native desktop dialog
- Rendering PDFs page by page with zoom and page navigation
- Writing page-specific notes in a dedicated editor pane
- Creating inline highlight regions directly on top of the rendered PDF page
- Attaching notes to individual highlights and exporting those highlights back onto the PDF pages
- Saving note drafts beside the source file as `filename.notes.json`
- Autosaving note drafts while you work
- Tracking recent files and restoring the last reading session on launch
- Exporting a new PDF copy with a notes appendix as `filename.annotated.pdf`

## Stack

- Electron for the desktop shell and file system access
- React for the renderer UI
- Vite for the frontend build and dev server
- `pdfjs-dist` for PDF rendering
- `pdf-lib` for exporting annotated PDF copies
- `electron-builder` for desktop packaging

## Development

Install dependencies:

```bash
npm install
```

Run the desktop app in development:

```bash
npm run dev
```

Build the renderer and Electron processes:

```bash
npm run build
```

Run the automated Electron smoke test against a local PDF:

```bash
npm run smoke:test -- "C:\path\to\file.pdf"
```

Create a packaged desktop build:

```bash
npm run dist
```

## Project Layout

- `electron/main.ts`: Electron window creation, native dialogs, draft saving, PDF export
- `electron/preload.ts`: safe renderer bridge exposed as `window.desktopApi`
- `src/App.tsx`: main UI and note-taking workflow
- `src/lib/pdf.ts`: `pdf.js` loading and page rendering helpers
- `src/lib/desktop-api.ts`: renderer-side types for the Electron bridge

## Storage Behavior

- Draft notes and highlight geometry are stored as JSON next to the source PDF so they can be reopened and edited later.
- App session state is stored in the Electron user data directory to keep recent files and restore the last opened document, page, and zoom level.
- Export creates a separate PDF copy rather than mutating the source file.

## Current Scope

Highlights are rendered back onto the exported PDF pages and the export still includes a notes appendix for readable summaries.
