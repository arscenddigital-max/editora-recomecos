// Links de acesso sem senha (área do cliente e área da editora).
// O link leva um "passe" assinado com o e-mail, o tipo de área e a validade.
"use strict";
const crypto = require("crypto");
const { env } = require("./util");

const SITE = () => (env("SITE_URL") || "https://www.editorarecomecos.com").replace(/\/+$/, "");
const EDITORA = () => (env("EDITORA_EMAIL") || "editorarecomecos@gmail.com").trim().toLowerCase();

function segredo() {
  const base = env("AUTH_SECRET") || env("SUPABASE_SECRET_KEY");
  if (!base) throw new Error("sem segredo para assinar os links (AUTH_SECRET / SUPABASE_SECRET_KEY)");
  return crypto.createHash("sha256").update("recomecos-acesso:" + base).digest();
}
const b64 = s => Buffer.from(s).toString("base64url");
const assinar = corpo => crypto.createHmac("sha256", segredo()).update(corpo).digest("base64url");

function criarPasse(email, area, horas) {
  const corpo = b64(JSON.stringify({ e: String(email).toLowerCase(), a: area, x: Date.now() + horas * 3600e3 }));
  return `${corpo}.${assinar(corpo)}`;
}

// Devolve o e-mail do passe, ou null se for inválido, vencido ou de outra área.
function lerPasse(passe, area) {
  const [corpo, assinatura] = String(passe || "").split(".");
  if (!corpo || !assinatura) return null;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !crypto.timingSafeEqual(esperado, recebido)) return null;
  let d;
  try { d = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")); } catch { return null; }
  if (!d || d.a !== area || !d.e || !(d.x > Date.now())) return null;
  if (area === "editora" && d.e !== EDITORA()) return null;
  return d.e;
}

const passeDaRequisicao = (req, area) => lerPasse(String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""), area);

const linkCliente = (email, dias = 30) => `${SITE()}/meus-pedidos#acesso=${criarPasse(email, "cliente", dias * 24)}`;
const linkEditora = (dias = 3) => `${SITE()}/editora#acesso=${criarPasse(EDITORA(), "editora", dias * 24)}`;

module.exports = { SITE, EDITORA, criarPasse, lerPasse, passeDaRequisicao, linkCliente, linkEditora };
