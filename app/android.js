// LHDF Launcher — ponte da tela com o Android (só age dentro do APK; no PC não faz nada)
// © 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.
(function () {
  "use strict";
  const N = window.LHDFNative;
  if (!N) return;

  // lista vem assinada do servidor LHDF: só vale se a assinatura bater com esta chave pública
  const CAT_URL = "https://lhdfmapadepalco3d.com.br/apps/catalogo.php";
  const CAT_PUB = "6ccJrv3eMLM4lCvVDbE6HxingBrFuxWHvoQZKMO31zM=";
  const cbs = {};
  let seq = 0, progFn = null, CAT = { programas: [] };
  window.__lhdfCb = (id, res) => { const f = cbs[id]; delete cbs[id]; if (f) f(res || {}); };
  window.__lhdfProg = p => { if (progFn) progFn(p); };
  const call = (fn, ...a) => new Promise(r => { const id = "c" + (++seq); cbs[id] = r; N[fn](id, ...a); });

  // tablet: o lado menor da tela tem 600 dp ou mais (padrão do Android)
  const TABLET = Math.min(screen.width, screen.height) >= 600;
  const b64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  function abrir(env) {
    try {
      if (!env || typeof env.catalogo !== "string" || typeof env.assinatura !== "string" || !window.nacl) return null;
      const msg = new TextEncoder().encode(env.catalogo);
      if (!window.nacl.sign.detached.verify(msg, b64(env.assinatura), b64(CAT_PUB))) return null;
      const c = JSON.parse(env.catalogo);
      return c && Array.isArray(c.programas) ? c : null;
    } catch (e) { return null; }
  }

  async function catalogo() {
    let c = null, origem = "internet";
    const r = await call("get", CAT_URL + "?t=" + Date.now());
    if (r.ok) {
      try { const env = JSON.parse(r.text); c = abrir(env); if (c) localStorage.setItem("lhdf-cat2", JSON.stringify(env)); } catch (e) {}
      if (!c) origem = "invalido";
    }
    if (!c && origem !== "invalido") {
      try { c = abrir(JSON.parse(localStorage.getItem("lhdf-cat2"))); origem = c ? "salvo" : "vazio"; } catch (e) { origem = "vazio"; }
    }
    c = c || { programas: [] };
    const todos = c.programas || [];
    // anúncio leva o link do APK do programa, mesmo que ele não apareça neste aparelho
    c.anuncios = (Array.isArray(c.anuncios) ? c.anuncios : []).map(a => {
      const p = todos.find(x => x.id === a.programa);
      return Object.assign({}, a, { link: p && p.android ? p.android.download || "" : "", icone: a.icone || (p && p.icone) || "" });
    });
    // app só para tablet não aparece no celular (lá ele vira o quadro "Conheça também")
    c.programas = todos.filter(p => p.android && p.android.pacote && (!p.android.somenteTablet || TABLET));
    const l = c.launcher = c.launcher || {};
    l.android = l.android || {};
    // no celular vale a versão do APK, não a do PC
    c.programas.forEach(p => { p.versao = p.android.versao || ""; });
    l.versao = l.android.versao || "";
    CAT = c;
    return { catalogo: c, origem };
  }

  const progOf = id => id === "launcher" ? { id, nome: "LHDF Launcher", android: CAT.launcher.android } : CAT.programas.find(p => p.id === id);

  window.lhdf = {
    catalogo,
    info: async () => Object.assign(JSON.parse(N.info()), { tablet: TABLET }),
    status: async () => {
      const pk = CAT.programas.map(p => p.android.pacote);
      const r = await call("installed", JSON.stringify(pk));
      const st = {};
      CAT.programas.forEach(p => { const i = r[p.android.pacote]; st[p.id] = i ? { instalado: true, versao: i.versao || "" } : { instalado: false }; });
      return st;
    },
    instalar: async id => {
      const p = progOf(id);
      const a = p && p.android;
      if (!a || !/^https:\/\//.test(a.download || "") || !/^[0-9a-f]{64}$/i.test(a.sha256 || ""))
        return { ok: false, erro: "Este programa ainda não está disponível para Android." };
      return call("install", id, a.download, (id + "-" + (a.versao || "app") + ".apk").replace(/[^\w.-]/g, "_"), a.sha256.toLowerCase());
    },
    cancelar: async id => N.cancel(id),
    abrir: async id => { const p = progOf(id); return p && N.open(p.android.pacote) ? { ok: true } : { ok: false, erro: "Não encontrei o app instalado." }; },
    desinstalar: async id => { const p = progOf(id); if (p) N.uninstall(p.android.pacote); return { ok: true }; },
    link: async url => N.link(url),
    onProgresso: f => { progFn = f; }
  };
})();
