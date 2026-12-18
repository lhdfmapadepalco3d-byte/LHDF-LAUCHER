// LHDF Launcher — processo principal
// © 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.
"use strict";
const { app, BrowserWindow, Menu, ipcMain, shell, net } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const cp = require("child_process");

// Lista de programas: lida da internet; sem internet usa a última baixada ou a que vem junto.
const CATALOG_URL =
  "https://raw.githubusercontent.com/lhdfmapadepalco3d-byte/LHDF-LAUCHER/main/catalogo.json";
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

// Aceita link de compartilhamento do Google Drive em qualquer formato e devolve o link de download direto.
function directUrl(link) {
  const s = String(link || "").trim();
  if (!s) return "";
  const m = s.match(/\/file\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
  if (/google\.com/i.test(s) && m)
    return `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`;
  return /^https:\/\//i.test(s) ? s : "";
}

// ---------- pasta do Google Drive ----------
// Lê a pasta pública (link "Qualquer pessoa com o link") e devolve [{id, nome}] dos arquivos.
function folderId(link) {
  const m = String(link || "").match(/\/folders\/([\w-]{10,})/) || String(link || "").match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : "";
}
async function listFolder(link) {
  const id = folderId(link);
  if (!id) return [];
  const r = await fetchWithTimeout(`https://drive.google.com/embeddedfolderview?id=${id}#list`, 10000, { cache: "no-store" });
  if (!r.ok) return [];
  const html = await r.text();
  const files = [];
  for (const part of html.split(/class="flip-entry"/).slice(1)) {
    const fid = (part.match(/\/file\/d\/([\w-]{10,})/) || part.match(/id="entry-([\w-]{10,})"/) || [])[1];
    const nome = ((part.match(/class="flip-entry-title"[^>]*>([^<]+)</) || [])[1] || "")
      .replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
    if (fid && nome) files.push({ id: fid, nome });
  }
  return files;
}
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const verOf = nome => (String(nome).match(/(\d+\.\d+(?:\.\d+)?)/) || [])[1] || "";
// Escolhe na pasta o instalador mais novo de um programa (pelo nome do arquivo).
function pickFile(files, padrao, ext, filtro) {
  const p = norm(padrao);
  const ok = files.filter(f => norm(f.nome).includes(p) && f.nome.toLowerCase().endsWith(ext) && (!filtro || filtro(f.nome.toLowerCase())));
  ok.sort((a, b) => cmpVer(verOf(b.nome), verOf(a.nome)));
  return ok[0] || null;
}
const driveLink = f => `https://drive.google.com/file/d/${f.id}/view`;
function fillFromFolder(prog, files) {
  const padrao = prog.arquivo || prog.nome;
  const w = prog.windows = prog.windows || {};
  const m = prog.mac = prog.mac || {};
  const found = [];
  if (!w.download) {
    const f = pickFile(files, padrao, ".exe", n => !/32\s*-?bits?|ia32/.test(n));
    if (f) { w.download = driveLink(f); found.push(f); }
  }
  const dmgs = n => /\.dmg$/.test(n);
  if (!m.arm64) {
    const f = pickFile(files, padrao, ".dmg", n => dmgs(n) && /arm64|apple|m1|silicon/.test(n)) ||
      pickFile(files, padrao, ".dmg", n => !/x64|intel/.test(n));
    if (f) { m.arm64 = driveLink(f); found.push(f); }
  }
  if (!m.x64) {
    const f = pickFile(files, padrao, ".dmg", n => /x64|intel/.test(n)) ||
      pickFile(files, padrao, ".dmg", n => !/arm64|apple|silicon/.test(n));
    if (f) { m.x64 = driveLink(f); found.push(f); }
  }
  // a versão do arquivo mais novo vale se o catálogo não tiver uma maior
  for (const f of found) { const v = verOf(f.nome); if (v && cmpVer(v, prog.versao) > 0) prog.versao = v; }
}
async function applyFolder(c) {
  if (!c.pastaDrive) return;
  let files = [];
  try { files = await listFolder(c.pastaDrive); } catch (e) {}
  if (!files.length) return;
  for (const p of c.programas || []) fillFromFolder(p, files);
  if (c.launcher) {
    const l = { arquivo: c.launcher.arquivo || "LHDF Launcher", versao: c.launcher.versao, windows: c.launcher.windows, mac: c.launcher.mac };
    fillFromFolder(l, files);
    Object.assign(c.launcher, { versao: l.versao, windows: l.windows, mac: l.mac });
  }
}

// ---------- catálogo ----------
function validCatalog(c) {
  return c && Array.isArray(c.programas) && c.programas.every(p => p && p.id && p.nome);
}
async function loadCatalog() {
  const cacheFile = path.join(app.getPath("userData"), "catalogo.json");
  try {
    const r = await fetchWithTimeout(CATALOG_URL + "?t=" + Date.now(), 8000, { cache: "no-store" });
    if (r.ok) {
      const c = JSON.parse(await r.text());
      if (validCatalog(c)) {
        try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(c)); } catch (e) {}
        await applyFolder(c);
        catalog = c;
        return { catalogo: c, origem: "internet" };
      }
    }
  } catch (e) {}
  for (const [f, origem] of [[cacheFile, "salvo"], [path.join(__dirname, "catalogo.json"), "padrao"]]) {
    try {
      const c = JSON.parse(fs.readFileSync(f, "utf8"));
      if (validCatalog(c)) { await applyFolder(c); catalog = c; return { catalogo: c, origem }; }
    } catch (e) {}
  }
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
function platformLink(prog) {
  if (IS_WIN) return directUrl(prog.windows && prog.windows.download);
  if (IS_MAC) {
    const m = prog.mac || {};
    return directUrl(process.arch === "arm64" ? m.arm64 || m.x64 : m.x64 || m.arm64);
  }
  return "";
}

async function download(url, prog, signal) {
  let r = await net.fetch(url, { signal, redirect: "follow" });
  // Google Drive às vezes devolve uma página "não foi possível verificar vírus": segue o formulário.
  if (r.ok && /text\/html/i.test(r.headers.get("content-type") || "")) {
    const html = await r.text();
    const action = (html.match(/<form[^>]+action="([^"]+)"/i) || [])[1];
    if (!action) throw new Error("O link do Google Drive não está liberado para qualquer pessoa com o link.");
    const params = new URLSearchParams();
    for (const m of html.matchAll(/<input[^>]+type="hidden"[^>]*>/gi)) {
      const n = (m[0].match(/name="([^"]+)"/) || [])[1];
      const v = (m[0].match(/value="([^"]*)"/) || [])[1] || "";
      if (n) params.set(n, v);
    }
    r = await net.fetch(action.replace(/&amp;/g, "&") + (action.includes("?") ? "&" : "?") + params, { signal });
  }
  if (!r.ok) throw new Error("Não foi possível baixar (erro " + r.status + ").");
  const total = parseInt(r.headers.get("content-length") || "0", 10);
  const cd = r.headers.get("content-disposition") || "";
  let name = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i) || [])[1] || "");
  const ext = IS_WIN ? ".exe" : ".dmg";
  if (!name || !/\.(exe|dmg|zip)$/i.test(name)) name = `${prog.id}-${prog.versao || "instalador"}${ext}`;
  name = name.replace(/[\\/:*?"<>|]/g, "_");
  const dir = path.join(app.getPath("temp"), "LHDF-Launcher");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const out = fs.createWriteStream(file);
  const reader = r.body.getReader();
  let got = 0, last = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise(res => out.once("drain", res));
      const now = Date.now();
      if (now - last > 150) { last = now; send("prog:progress", { id: prog.id, fase: "baixando", got, total }); }
    }
  } finally {
    await new Promise(res => out.end(res));
  }
  if (total && got < total) throw new Error("O download foi interrompido. Tente de novo.");
  if (got < 100 * 1024) throw new Error("O arquivo baixado é pequeno demais — confira o link no catálogo.");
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
  const url = platformLink(prog);
  if (!url) return { ok: false, erro: "Este programa ainda não está disponível para o seu sistema." };
  const ac = new AbortController();
  busy.set(id, ac);
  try {
    send("prog:progress", { id, fase: "baixando", got: 0, total: 0 });
    const file = await download(url, prog, ac.signal);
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
