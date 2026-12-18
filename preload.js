// ponte segura entre a tela e o processo principal
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("lhdf", {
  catalogo: () => ipcRenderer.invoke("cat:get"),
  status: () => ipcRenderer.invoke("prog:status"),
  info: () => ipcRenderer.invoke("app:info"),
  instalar: id => ipcRenderer.invoke("prog:install", id),
  cancelar: id => ipcRenderer.invoke("prog:cancel", id),
  abrir: id => ipcRenderer.invoke("prog:open", id),
  desinstalar: id => ipcRenderer.invoke("prog:uninstall", id),
  link: url => ipcRenderer.invoke("app:link", url),
  onProgresso: f => ipcRenderer.on("prog:progress", (e, p) => f(p))
});
