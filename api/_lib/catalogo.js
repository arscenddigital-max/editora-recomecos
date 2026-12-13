// Lê o catálogo (assets/js/books.js) no servidor.
// Assim os preços ficam num lugar só, e o servidor nunca confia no preço enviado pelo navegador.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { ErroCliente, ErroInterno } = require("./util");

let cache = null;

function carregar() {
  if (cache) return cache;
  const arquivo = path.join(process.cwd(), "assets", "js", "books.js");
  let codigo;
  try { codigo = fs.readFileSync(arquivo, "utf8"); }
  catch (e) { throw new ErroInterno("CATALOGO", `não encontrei ${arquivo} (${e.code})`); }
  const ctx = { window: {} };
  vm.runInNewContext(codigo, ctx, { timeout: 1000 });
  cache = { livros: ctx.window.LIVROS || {}, loja: ctx.window.LOJA || {} };
  return cache;
}

// "39,90" -> 3990 (centavos)
function precoEmCentavos(livro) {
  if (livro.gratis) return 0;
  const p = String(livro.preco || "").replace(/\./g, "").replace(",", ".");
  const n = Number(p);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

function vendavel(livro) {
  if (!livro || livro.categoria === "lancamento" || livro.vendaOnline === false) return false;
  return livro.gratis === true || precoEmCentavos(livro) !== null;
}

// Recebe [{id, qtd}] do navegador e devolve os itens com dados e preços do catálogo.
function montarItens(lista) {
  const { livros, loja } = carregar();
  if (!Array.isArray(lista) || !lista.length) throw new ErroCliente("Seu carrinho está vazio.");
  const juntos = new Map();
  for (const it of lista.slice(0, 50)) {
    const id = String(it && it.id || "");
    const qtd = Math.floor(Number(it && it.qtd));
    if (!id || !Number.isFinite(qtd) || qtd < 1) continue;
    juntos.set(id, Math.min(20, (juntos.get(id) || 0) + qtd));
  }
  const medPadrao = loja.medidasPadraoCm || { largura: 14, comprimento: 21, altura: 2 };
  const pesoPadrao = Number(loja.pesoPadraoGramas || 150);
  const itens = [];
  for (const [id, qtd] of juntos) {
    const l = livros[id];
    if (!vendavel(l)) throw new ErroCliente("Um dos livros do carrinho não está disponível para compra pelo site. Atualize a página e tente de novo.");
    const m = Object.assign({}, medPadrao, l.medidasCm || {});
    itens.push({
      id,
      titulo: l.titulo,
      qtd,
      precoCentavos: precoEmCentavos(l),
      gratis: l.gratis === true,
      pesoGramas: Number(l.pesoGramas || pesoPadrao),
      medidas: { largura: Number(m.largura), comprimento: Number(m.comprimento), altura: Number(m.altura) }
    });
  }
  if (!itens.length) throw new ErroCliente("Seu carrinho está vazio.");
  return itens;
}

const subtotalCentavos = itens => itens.reduce((s, i) => s + i.precoCentavos * i.qtd, 0);

module.exports = { carregar, montarItens, subtotalCentavos, vendavel, precoEmCentavos };
