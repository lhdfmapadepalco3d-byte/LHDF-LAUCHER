// LHDF Launcher — ponte da tela com o Android (só age dentro do APK; no PC não faz nada)
// © 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.
(function () {
  "use strict";
  const N = window.LHDFNative;
  if (!N) return;

  const CAT_URL = "https://raw.githubusercontent.com/lhdfmapadepalco3d-byte/LHDF-LAUCHER/main/catalogo.json";
  const cbs = {};
  let seq = 0, progFn = null, CAT = { programas: [] };
  window.__lhdfCb = (id, res) => { const f = cbs[id]; delete cbs[id]; if (f) f(res || {}); };
  window.__lhdfProg = p => { if (progFn) progFn(p); };
  const call = (fn, ...a) => new Promise(r => { const id = "c" + (++seq); cbs[id] = r; N[fn](id, ...a); });

  function cmpVer(a, b) {
    const pa = String(a || "0").split(/[.-]/).map(n => parseInt(n, 10) || 0), pb = String(b || "0").split(/[.-]/).map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  }
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const verOf = n => (String(n).match(/(\d+\.\d+(?:\.\d+)?)/) || [])[1] || "";
  const folderId = l => (String(l || "").match(/\/folders\/([\w-]{10,})/) || String(l || "").match(/[?&]id=([\w-]{10,})/) || [])[1] || "";
  function directUrl(link) {
    const s = String(link || "").trim();
    const m = s.match(/\/file\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
    if (/google\.com/i.test(s) && m) return `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`;
    return /^https:\/\//i.test(s) ? s : "";
  }
  function parseFolder(html) {
    const out = [];
    for (const part of html.split(/class="flip-entry"/).slice(1)) {
      const id = (part.match(/\/file\/d\/([\w-]{10,})/) || part.match(/id="entry-([\w-]{10,})"/) || [])[1];
      const nome = ((part.match(/class="flip-entry-title"[^>]*>([^<]+)</) || [])[1] || "").replace(/&amp;/g, "&").trim();
      if (id && nome) out.push({ id, nome });
    }
    return out;
  }
  // pega na pasta do Drive o .apk mais novo do programa, pelo nome do arquivo
  function fill(a, padrao, files) {
    if (a.download) return;
    const p = norm(padrao);
    const ok = files.filter(f => norm(f.nome).includes(p) && /\.apk$/i.test(f.nome));
    ok.sort((x, y) => cmpVer(verOf(y.nome), verOf(x.nome)));
    if (!ok[0]) return;
    a.download = `https://drive.google.com/file/d/${ok[0].id}/view`;
    const v = verOf(ok[0].nome);
    if (v && cmpVer(v, a.versao) > 0) a.versao = v;
  }

  async function catalogo() {
    let c = null, origem = "internet";
    const r = await call("get", CAT_URL + "?t=" + Date.now());
    if (r.ok) { try { c = JSON.parse(r.text); } catch (e) {} }
    if (c && Array.isArray(c.programas)) { try { localStorage.setItem("lhdf-cat", JSON.stringify(c)); } catch (e) {} }
    else {
      try { c = JSON.parse(localStorage.getItem("lhdf-cat")); origem = "salvo"; } catch (e) { c = null; }
      if (!c) { try { c = await (await fetch("catalogo.json")).json(); origem = "padrao"; } catch (e) { c = { programas: [] }; origem = "vazio"; } }
    }
    c.programas = (c.programas || []).filter(p => p.android && p.android.pacote);
    const l = c.launcher = c.launcher || {};
    l.android = l.android || {};
    const fid = folderId(c.pastaDrive);
    if (fid) {
      const f = await call("get", "https://drive.google.com/embeddedfolderview?id=" + fid);
      if (f.ok) {
        const files = parseFolder(f.text);
        c.programas.forEach(p => fill(p.android, p.arquivo || p.nome, files));
        fill(l.android, l.arquivo || "LHDF Launcher", files);
      }
    }
    // no celular vale a versão do APK, não a do PC
    c.programas.forEach(p => { p.versao = p.android.versao || ""; });
    l.versao = l.android.versao || "";
    CAT = c;
    return { catalogo: c, origem };
  }

  const progOf = id => id === "launcher" ? { id, nome: "LHDF Launcher", android: CAT.launcher.android } : CAT.programas.find(p => p.id === id);

  window.lhdf = {
    catalogo,
    info: async () => JSON.parse(N.info()),
    status: async () => {
      const pk = CAT.programas.map(p => p.android.pacote);
      const r = await call("installed", JSON.stringify(pk));
      const st = {};
      CAT.programas.forEach(p => { const i = r[p.android.pacote]; st[p.id] = i ? { instalado: true, versao: i.versao || "" } : { instalado: false }; });
      return st;
    },
    instalar: async id => {
      const p = progOf(id);
      const url = p && directUrl(p.android.download);
      if (!url) return { ok: false, erro: "Este programa ainda não está disponível para Android." };
      return call("install", id, url, (id + "-" + (p.android.versao || "app") + ".apk").replace(/[^\w.-]/g, "_"));
    },
    cancelar: async id => N.cancel(id),
    abrir: async id => { const p = progOf(id); return p && N.open(p.android.pacote) ? { ok: true } : { ok: false, erro: "Não encontrei o app instalado." }; },
    desinstalar: async id => { const p = progOf(id); if (p) N.uninstall(p.android.pacote); return { ok: true }; },
    link: async url => N.link(url),
    onProgresso: f => { progFn = f; }
  };
})();
