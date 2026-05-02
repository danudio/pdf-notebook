import { contextBridge, ipcRenderer } from 'electron';
const desktopApi = {
    openPdf: () => ipcRenderer.invoke('pdf:open'),
    openPdfFromPath: (pdfPath) => ipcRenderer.invoke('pdf:open-path', pdfPath),
    getSessionState: () => ipcRenderer.invoke('session:get'),
    updateSession: (payload) => ipcRenderer.invoke('session:update', payload),
    saveDraft: (payload) => ipcRenderer.invoke('draft:save', payload),
    exportAnnotatedPdf: (payload) => ipcRenderer.invoke('pdf:export', payload),
};
contextBridge.exposeInMainWorld('desktopApi', desktopApi);
//# sourceMappingURL=preload.js.map