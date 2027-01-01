// LHDF Launcher — processo principal
// © 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.
"use strict";
const { app, BrowserWindow, Menu, ipcMain, shell, net } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const cp = require("child_process");

const crypto = require("crypto");

// Lista de programas: vem assinada do servidor LHDF; sem internet usa a última lista assinada salva.
// O launcher só aceita a lista se a assinatura bater com esta chave pública, e só instala arquivos
// cujo SHA-256 bata com o da lista.
const CATALOG_URL = "https://lhdfmapadepalco3d.com.br/apps/catalogo.php";
const CATALOG_PUB = "6ccJrv3eMLM4lCvVDbE6HxingBrFuxWHvoQZKMO31zM=";
const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let catalog = null;
const busy = new Map(); // id -> AbortController

// ---------- janela ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#0b1017",
    title: "LHDF Launcher",
    icon: path.join(__dirname, "build", "icon.png"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, "app", "index.html"));
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", e => e.preventDefault());
}
app.on("second-instance", () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

// ---------- utilidades ----------
function cmpVer(a, b) {
  const pa = String(a || "0").split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b || "0").split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function run(cmd, args) {
  return new Promise(resolve => {
    cp.execFile(cmd, args, { encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (err, out) => resolve(err ? "" : out || ""));
  });
}

async function fetchWithTimeout(url, ms, opts = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await net.fetch(url, { ...opts, signal: ac.signal }); }
  finally { clearTimeout(t); }
}

// ---------- catálogo assinado ----------
function chavePublica() {
  const raw = Buffer.from(CATALOG_PUB, "base64");
  const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]);
  return crypto.createPublicKey({ key: der, format: "der", type: "spki" });
}
// devolve o catálogo se a assinatura conferir; senão null
function abrirEnvelope(env) {
  try {
    if (!env || typeof env.catalogo !== "string" || typeof env.assinatura !== "string") return null;
    const ok = crypto.verify(null, Buffer.from(env.catalogo, "utf8"), chavePublica(), Buffer.from(env.assinatura, "base64"));
    if (!ok) return null;
    const c = JSON.parse(env.catalogo);
    return c && Array.isArray(c.programas) && c.programas.every(p => p && p.id && p.nome) ? c : null;
  } catch (e) { return null; }
}
async function loadCatalog() {
  const cacheFile = path.join(app.getPath("userData"), "catalogo-assinado.json");
  try {
    const r = await fetchWithTimeout(CATALOG_URL + "?t=" + Date.now(), 10000, { cache: "no-store" });
    if (r.ok) {
      const env = JSON.parse(await r.text());
      const c = abrirEnvelope(env);
      if (c) {
        try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(env)); } catch (e) {}
        catalog = c;
        return { catalogo: c, origem: "internet" };
      }
      catalog = { programas: [] };
      return { catalogo: catalog, origem: "invalido" };
    }
  } catch (e) {}
  try {
    const c = abrirEnvelope(JSON.parse(fs.readFileSync(cacheFile, "utf8")));
    if (c) { catalog = c; return { catalogo: c, origem: "salvo" }; }
  } catch (e) {}
  catalog = { programas: [] };
  return { catalogo: catalog, origem: "vazio" };
}
const findProg = id => (id === "launcher" ? launcherAsProg() : (catalog && catalog.programas || []).find(p => p.id === id));
function launcherAsProg() {
  const l = (catalog && catalog.launcher) || {};
  return { id: "launcher", nome: "LHDF Launcher", versao: l.versao, windows: { ...(l.windows || {}), atualizarSilencioso: true }, mac: l.mac || {} };
}

// ---------- programas instalados ----------
// Windows: lê "Aplicativos instalados" (registro Uninstall) e procura pelo nome do programa.
async function windowsInstalled() {
  const roots = [
    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
    "HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall"
  ];
  const list = [];
  for (const root of roots) {
    const out = await run("reg", ["query", root, "/s"]);
    let cur = null;
    for (const line of out.split(/\r?\n/)) {
      if (/^HKEY_/.test(line)) { cur = { key: line.trim() }; list.push(cur); continue; }
      const m = line.match(/^\s+(\S[^\t]*?)\s+REG_(?:SZ|EXPAND_SZ)\s+(.*)$/);
      if (cur && m) cur[m[1]] = m[2].trim();
    }
  }
  return list.filter(e => e.DisplayName);
}
function exeFromEntry(e, prog) {
  let p = (e.DisplayIcon || "").replace(/,\s*-?\d+$/, "").replace(/^"|"$/g, "");
  if (p && /\.exe$/i.test(p) && !/desinstalar|uninstall/i.test(path.basename(p)) && fs.existsSync(p)) return p;
  if (e.InstallLocation) {
    const dir = e.InstallLocation.replace(/^"|"$/g, "");
    const guess = path.join(dir, (prog.windows && prog.windows.nomeInstalado || prog.nome) + ".exe");
    if (fs.existsSync(guess)) return guess;
    try {
      const exe = fs.readdirSync(dir).find(f => /\.exe$/i.test(f) && !/desinstalar|uninstall/i.test(f));
      if (exe) return path.join(dir, exe);
    } catch (err) {}
  }
  return "";
}
function macAppPath(prog) {
  const name = (prog.mac && prog.mac.app) || prog.nome + ".app";
  for (const dir of ["/Applications", path.join(os.homedir(), "Applications")]) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return p;
  }
  return "";
}
async function statusAll() {
  const progs = (catalog && catalog.programas) || [];
  const res = {};
  if (IS_WIN) {
    const entries = await windowsInstalled();
    for (const p of progs) {
      const want = String((p.windows && p.windows.nomeInstalado) || p.nome).toLowerCase();
      const e = entries.find(x => x.DisplayName.toLowerCase() === want) ||
        entries.find(x => x.DisplayName.toLowerCase().startsWith(want));
      res[p.id] = e
        ? { instalado: true, versao: e.DisplayVersion || "", caminho: exeFromEntry(e, p), desinstalar: e.UninstallString || "" }
        : { instalado: false };
    }
  } else if (IS_MAC) {
    for (const p of progs) {
      const ap = macAppPath(p);
      if (!ap) { res[p.id] = { instalado: false }; continue; }
      const v = (await run("defaults", ["read", path.join(ap, "Contents", "Info"), "CFBundleShortVersionString"])).trim();
      res[p.id] = { instalado: true, versao: v, caminho: ap };
    }
  } else {
    for (const p of progs) res[p.id] = { instalado: false };
  }
  return res;
}

// ---------- download ----------
// o instalador certo para este sistema: { download, sha256, arquivo }
function platformItem(prog) {
  let it = null;
  if (IS_WIN) it = prog.windows;
  else if (IS_MAC) { const m = prog.mac || {}; it = process.arch === "arm64" ? m.arm64 || m.x64 : m.x64 || m.arm64; }
  if (!it || !/^https:\/\//i.test(it.download || "") || !/^[0-9a-f]{64}$/i.test(it.sha256 || "")) return null;
  return it;
}

async function download(item, prog, signal) {
  let r = await net.fetch(item.download, { signal, redirect: "follow" });
  // Google Drive às vezes devolve a página "não foi possível verificar vírus": segue o formulário
  // (o SHA-256 abaixo continua garantindo que o arquivo é o original)
  if (r.ok && /text\/html/i.test(r.headers.get("content-type") || "")) {
    const html = await r.text();
    const action = (html.match(/<form[^>]+action="([^"]+)"/i) || [])[1];
    if (!action) throw new Error("Não foi possível baixar do Google Drive. Tente de novo mais tarde.");
    const params = new URLSearchParams();
    for (const m of html.matchAll(/<input[^>]+type="hidden"[^>]*>/gi)) {
      const n = (m[0].match(/name="([^"]+)"/) || [])[1];
      const v = (m[0].match(/value="([^"]*)"/) || [])[1] || "";
      if (n) params.set(n, v);
    }
    const a = action.replace(/&amp;/g, "&");
    r = await net.fetch(a + (a.includes("?") ? "&" : "?") + params, { signal });
  }
  if (!r.ok) throw new Error("Não foi possível baixar (erro " + r.status + ").");
  const total = parseInt(r.headers.get("content-length") || "0", 10);
  const cd = r.headers.get("content-disposition") || "";
  let name = item.arquivo || decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i) || [])[1] || "");
  const ext = IS_WIN ? ".exe" : ".dmg";
  if (!name || !/\.(exe|dmg|zip)$/i.test(name)) name = `${prog.id}-${prog.versao || "instalador"}${ext}`;
  name = name.replace(/[\\/:*?"<>|]/g, "_");
  const dir = path.join(app.getPath("temp"), "LHDF-Launcher");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const out = fs.createWriteStream(file);
  const reader = r.body.getReader();
  const hash = crypto.createHash("sha256");
  let got = 0, last = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      hash.update(value);
      if (!out.write(Buffer.from(value))) await new Promise(res => out.once("drain", res));
      const now = Date.now();
      if (now - last > 150) { last = now; send("prog:progress", { id: prog.id, fase: "baixando", got, total }); }
    }
  } finally {
    await new Promise(res => out.end(res));
  }
  if (total && got < total) throw new Error("O download foi interrompido. Tente de novo.");
  if (hash.digest("hex").toLowerCase() !== item.sha256.toLowerCase()) {
    try { fs.unlinkSync(file); } catch (e) {}
    throw new Error("O arquivo baixado não confere com o original da LHDF. Por segurança, ele não foi instalado.");
  }
  return file;
}

// ---------- instalar ----------
function installWindows(file, prog, silent) {
  return new Promise((resolve, reject) => {
    const args = silent ? ["/S"] : [];
    const child = cp.spawn(file, args, { detached: prog.id === "launcher", stdio: "ignore", windowsHide: false });
    child.on("error", reject);
    if (prog.id === "launcher") { child.unref(); setTimeout(() => app.quit(), 800); return resolve(); }
    child.on("exit", () => resolve());
  });
}
async function installMac(file, prog) {
  const appName = (prog.mac && prog.mac.app) || prog.nome + ".app";
  const dest = path.join("/Applications", appName);
  let src = "", mount = "";
  try {
    if (/\.zip$/i.test(file)) {
      const dir = file.replace(/\.zip$/i, "");
      fs.rmSync(dir, { recursive: true, force: true });
      await run("ditto", ["-x", "-k", file, dir]);
      const found = fs.readdirSync(dir).find(f => f.endsWith(".app"));
      if (found) src = path.join(dir, found);
    } else {
      const out = await run("hdiutil", ["attach", "-nobrowse", "-noautoopen", file]);
      mount = (out.match(/\t(\/Volumes\/.+)$/m) || [])[1] || "";
      if (mount) {
        const found = fs.readdirSync(mount).find(f => f.endsWith(".app"));
        if (found) src = path.join(mount, found);
      }
    }
    if (!src) throw new Error("app não encontrado");
    fs.rmSync(dest, { recursive: true, force: true });
    const ok = await new Promise(res => cp.execFile("ditto", [src, dest], err => res(!err)));
    if (!ok) throw new Error("sem permissão");
    await run("xattr", ["-dr", "com.apple.quarantine", dest]);
  } catch (e) {
    // sem permissão para gravar em Aplicativos: abre o .dmg para a pessoa arrastar
    await shell.openPath(file);
    return "manual";
  } finally {
    if (mount) await run("hdiutil", ["detach", mount, "-quiet"]);
  }
  if (prog.id === "launcher") { cp.spawn("open", ["-n", dest], { detached: true, stdio: "ignore" }).unref(); app.quit(); }
  return "ok";
}

// ---------- canais com a tela ----------
ipcMain.handle("cat:get", () => loadCatalog());
ipcMain.handle("prog:status", () => statusAll());
ipcMain.handle("app:info", () => ({ versao: app.getVersion(), plataforma: process.platform, arch: process.arch }));
ipcMain.handle("app:link", (e, url) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); });

ipcMain.handle("prog:install", async (e, id) => {
  const prog = findProg(id);
  if (!prog) return { ok: false, erro: "Programa não encontrado." };
  if (busy.has(id)) return { ok: false, erro: "Já está baixando." };
  const item = platformItem(prog);
  if (!item) return { ok: false, erro: "Este programa ainda não está disponível para o seu sistema." };
  const ac = new AbortController();
  busy.set(id, ac);
  try {
    send("prog:progress", { id, fase: "baixando", got: 0, total: 0 });
    const file = await download(item, prog, ac.signal);
    send("prog:progress", { id, fase: "instalando" });
    let modo = "ok";
    if (IS_WIN) {
      const st = id === "launcher" ? { instalado: true } : (await statusAll())[id] || {};
      const silent = !!(st.instalado && prog.windows && prog.windows.atualizarSilencioso);
      await installWindows(file, prog, silent);
    } else if (IS_MAC) {
      modo = await installMac(file, prog);
    }
    return { ok: true, modo };
  } catch (err) {
    if (ac.signal.aborted) return { ok: false, cancelado: true };
    return { ok: false, erro: err && err.message ? err.message : "Falha no download." };
  } finally {
    busy.delete(id);
    send("prog:progress", { id, fase: "fim" });
  }
});

ipcMain.handle("prog:cancel", (e, id) => { const ac = busy.get(id); if (ac) ac.abort(); });

ipcMain.handle("prog:open", async (e, id) => {
  const st = (await statusAll())[id];
  if (!st || !st.instalado || !st.caminho) return { ok: false, erro: "Não encontrei o programa instalado." };
  if (IS_MAC) { cp.spawn("open", [st.caminho], { detached: true, stdio: "ignore" }).unref(); return { ok: true }; }
  const err = await shell.openPath(st.caminho);
  return err ? { ok: false, erro: err } : { ok: true };
});

ipcMain.handle("prog:uninstall", async (e, id) => {
  const st = (await statusAll())[id];
  if (!st || !st.instalado) return { ok: false, erro: "O programa não está instalado." };
  if (IS_MAC) {
    try { await shell.trashItem(st.caminho); return { ok: true }; }
    catch (err) { return { ok: false, erro: "Não foi possível mover para o Lixo." }; }
  }
  const s = st.desinstalar || "";
  const m = s.match(/^"([^"]+)"\s*(.*)$/) || s.match(/^(\S+\.exe)\s*(.*)$/i);
  if (!m) return { ok: false, erro: "Desinstale em Configurações › Aplicativos." };
  await new Promise(res => {
    const c = cp.spawn(m[1], m[2] ? m[2].split(/\s+/) : [], { stdio: "ignore" });
    c.on("error", res); c.on("exit", res);
  });
  return { ok: true };
});
