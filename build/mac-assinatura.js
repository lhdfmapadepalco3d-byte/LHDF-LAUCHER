// Depois do empacotamento no Mac:
// - com certificado Developer ID (CSC_LINK), o electron-builder já assinou: não faz nada aqui;
// - sem certificado, faz uma assinatura "ad-hoc" (obrigatória para rodar em Mac com chip Apple M1/M2/M3...).
const { execFileSync } = require("child_process");
const path = require("path");
exports.default = async function (context) {
  if (context.electronPlatformName !== "darwin") return;
  if (process.env.CSC_LINK || process.env.CSC_NAME) return;
  const app = path.join(context.appOutDir, context.packager.appInfo.productFilename + ".app");
  console.log("  • assinatura ad-hoc (sem certificado Apple):", app);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
};
