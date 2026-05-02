# Workspace Instructions

- Project: Electron desktop PDF reader and note-taking app named Margin Note.
- Renderer stack: React + TypeScript + Vite.
- Desktop stack: Electron main and preload scripts in `electron/`.
- PDF rendering: `pdfjs-dist`.
- PDF export: `pdf-lib`.
- Draft persistence: save JSON beside the selected PDF as `filename.notes.json`, including page notes and inline highlight geometry.
- Session persistence: remember recent PDFs and restore the last document, page, and zoom from Electron user data.
- Export behavior: create a separate `filename.annotated.pdf` copy with inline highlight overlays and a notes appendix.
- Key commands:
  - `npm run dev` starts the Vite renderer and Electron shell.
  - `npm run build` builds the renderer and Electron outputs.
  - `npm run dist` packages the desktop app with electron-builder.
- Keep changes focused on the desktop PDF workflow and preserve the current light editorial UI direction.