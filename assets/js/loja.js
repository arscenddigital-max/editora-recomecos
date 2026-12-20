/* =========================================================
   LOJA — carrinho de compras (funciona em todas as páginas)
   Guarda os livros escolhidos no navegador do cliente.
   ========================================================= */
(() => {
  "use strict";
  const CHAVE = "recomecos_carrinho_v1";
  const MAX_QTD = 20;
  const livros = () => window.LIVROS || {};
  const $ = (s, c = document) => c.querySelector(s);
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const centavos = b => {
    if (!b) return null;
    if (b.gratis) return 0;
    const n = Number(String(b.preco || "").replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
  };
  const vendavel = b => !!b && b.categoria !== "lancamento" && b.vendaOnline !== false && (b.gratis === true || centavos(b) !== null);
  const reais = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  /* ---------- dados ---------- */
  let itens = [];
  try { itens = JSON.parse(localStorage.getItem(CHAVE) || "[]"); } catch { itens = []; }
  itens = (Array.isArray(itens) ? itens : []).filter(i => i && vendavel(livros()[i.id]) && i.qtd > 0);
  const ouvintes = new Set();
  const salvar = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify(itens)); } catch {}
    ouvintes.forEach(fn => fn(api.itens()));
  };

  const api = {
    vendavel, centavos, reais,
    itens: () => itens.map(i => ({ ...i, livro: livros()[i.id] })),
    quantidade: () => itens.reduce((s, i) => s + i.qtd, 0),
    subtotalCentavos: () => itens.reduce((s, i) => s + (centavos(livros()[i.id]) || 0) * i.qtd, 0),
    adicionar(id, qtd = 1) {
      if (!vendavel(livros()[id])) return;
      const it = itens.find(i => i.id === id);
      if (it) it.qtd = Math.min(MAX_QTD, it.qtd + qtd); else itens.push({ id, qtd: Math.min(MAX_QTD, qtd) });
      salvar();
    },
    definir(id, qtd) {
      const it = itens.find(i => i.id === id);
      if (!it) return;
      if (qtd < 1) itens = itens.filter(i => i.id !== id); else it.qtd = Math.min(MAX_QTD, qtd);
      salvar();
    },
    remover(id) { itens = itens.filter(i => i.id !== id); salvar(); },
    limpar() { itens = []; salvar(); },
    aoMudar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
    abrir: () => abrirGaveta(),
    fechar: () => fecharGaveta()
  };
  window.Carrinho = api;

  // Outra aba mudou o carrinho
  window.addEventListener("storage", e => {
    if (e.key !== CHAVE) return;
    try { itens = JSON.parse(e.newValue || "[]"); } catch { itens = []; }
    ouvintes.forEach(fn => fn(api.itens()));
  });

  /* ---------- botão do carrinho no cabeçalho ---------- */
  const ICONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/></svg>';
  const ICONE_CONTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>';
  function montarBotao() {
    const alvo = $(".header__inner");
    if (!alvo || $(".cart-btn", alvo)) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cart-btn";
    btn.setAttribute("aria-label", "Abrir carrinho");
    btn.innerHTML = `${ICONE}<span class="cart-btn__count" aria-hidden="true">0</span>`;
    const burger = $(".burger", alvo);
    alvo.insertBefore(btn, burger || null);
    btn.addEventListener("click", abrirGaveta);
    // Área do cliente (Meus pedidos), ao lado do carrinho
    if (!$(".acct-btn", alvo)) {
      const conta = document.createElement("a");
      conta.className = "acct-btn";
      conta.href = "meus-pedidos";
      conta.setAttribute("aria-label", "Área do cliente: meus pedidos");
      conta.innerHTML = `${ICONE_CONTA}<span class="acct-btn__tip">Área do cliente</span>`;
      alvo.insertBefore(conta, btn);
    }
  }
  function atualizarBotao() {
    const n = api.quantidade();
    document.querySelectorAll(".cart-btn").forEach(b => {
      const c = $(".cart-btn__count", b);
      c.textContent = n;
      b.classList.toggle("has-items", n > 0);
      b.setAttribute("aria-label", n ? `Abrir carrinho (${n} ${n === 1 ? "livro" : "livros"})` : "Abrir carrinho");
    });
  }

  /* ---------- gaveta lateral ---------- */
  let gaveta = null, ultimoFoco = null;
  function montarGaveta() {
    if (gaveta || document.body.dataset.semGaveta !== undefined) return;
    gaveta = document.createElement("div");
    gaveta.className = "drawer";
    gaveta.setAttribute("aria-hidden", "true");
    gaveta.innerHTML = `
      <div class="drawer__backdrop" data-fechar-carrinho></div>
      <aside class="drawer__panel" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <header class="drawer__head">
          <h2 id="drawer-title">Seu carrinho</h2>
          <button class="drawer__close" data-fechar-carrinho aria-label="Fechar carrinho">×</button>
        </header>
        <div class="drawer__body"></div>
        <footer class="drawer__foot">
          <div class="drawer__total"><span>Subtotal</span><strong class="drawer__subtotal">R$ 0,00</strong></div>
          <p class="drawer__note">O frete é calculado no próximo passo, pelo seu CEP.</p>
          <a class="btn btn--gold drawer__go" href="checkout"><span>Finalizar compra</span></a>
          <button class="drawer__keep" data-fechar-carrinho>Continuar comprando</button>
        </footer>
      </aside>`;
    document.body.appendChild(gaveta);
    gaveta.addEventListener("click", e => {
      if (e.target.closest("[data-fechar-carrinho]")) return fecharGaveta();
      const b = e.target.closest("[data-qtd]");
      if (b) {
        const id = b.closest("[data-item]").dataset.item;
        const it = itens.find(i => i.id === id);
        if (it) api.definir(id, it.qtd + Number(b.dataset.qtd));
      }
      const rm = e.target.closest("[data-remover]");
      if (rm) api.remover(rm.closest("[data-item]").dataset.item);
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && gaveta.classList.contains("is-open")) fecharGaveta(); });
  }
  function desenharGaveta() {
    if (!gaveta) return;
    const lista = api.itens();
    const corpo = $(".drawer__body", gaveta);
    if (!lista.length) {
      corpo.innerHTML = `<div class="drawer__empty"><span aria-hidden="true">${ICONE}</span><p>Seu carrinho está vazio.</p><a class="link-arrow" href="index.html#catalogo" data-fechar-carrinho>Ver os livros <i>→</i></a></div>`;
    } else {
      corpo.innerHTML = `<ul class="cart-list">${lista.map(i => {
        const c = centavos(i.livro);
        return `<li class="cart-item" data-item="${esc(i.id)}">
          <img src="${esc(i.livro.imagem)}" alt="" />
          <div class="cart-item__info">
            <p class="cart-item__title">${esc(i.livro.titulo)}</p>
            <p class="cart-item__price">${c === 0 ? "Gratuito · só o frete" : reais(c)}</p>
            <div class="cart-item__row">
              <div class="qty" role="group" aria-label="Quantidade">
                <button data-qtd="-1" aria-label="Diminuir">−</button><span>${i.qtd}</span><button data-qtd="1" aria-label="Aumentar">+</button>
              </div>
              <button class="cart-item__rm" data-remover>Remover</button>
            </div>
          </div>
        </li>`;
      }).join("")}</ul>`;
    }
    $(".drawer__subtotal", gaveta).textContent = reais(api.subtotalCentavos());
    $(".drawer__foot", gaveta).hidden = !lista.length;
  }
  function abrirGaveta() {
    if (!gaveta) return (location.href = "checkout");
    ultimoFoco = document.activeElement;
    desenharGaveta();
    gaveta.classList.add("is-open");
    gaveta.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    setTimeout(() => $(".drawer__close", gaveta).focus(), 60);
  }
  function fecharGaveta() {
    if (!gaveta) return;
    gaveta.classList.remove("is-open");
    gaveta.setAttribute("aria-hidden", "true");
    document.body.classList.remove("drawer-open");
    ultimoFoco?.focus?.();
  }

  /* ---------- botões "Adicionar ao carrinho" em qualquer lugar ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-add-cart]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    api.adicionar(b.dataset.addCart, 1);
    // fecha a janela do livro, se estiver aberta, e mostra o carrinho
    document.querySelector("#modal.is-open [data-close]")?.click();
    b.classList.add("is-added");
    setTimeout(() => b.classList.remove("is-added"), 900);
    abrirGaveta();
  }, true);

  function iniciar() {
    montarBotao();
    montarGaveta();
    atualizarBotao();
    api.aoMudar(() => { atualizarBotao(); desenharGaveta(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
