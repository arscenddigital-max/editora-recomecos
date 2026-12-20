/* Página "Meus pedidos" (cliente). */
(function () {
  "use strict";
  const { $, esc, reais, data, METODO, ETAPA, endereco, passe, sair, api, ligarLogin } = window.Area;
  const CHAVE = "recomecos_acesso_cliente";
  const PASSOS = [
    ["pago", "Pagamento confirmado"],
    ["preparando", "Preparando envio"],
    ["enviado", "Enviado"],
    ["entregue", "Entregue"]
  ];
  const ORDEM = { preparando: 1, enviado: 2, entregue: 3 };

  function linhaDoTempo(p) {
    if (!(p.etapa in ORDEM)) return "";
    const atual = ORDEM[p.etapa];
    const quando = [data(p.data), "", p.enviadoEm ? data(p.enviadoEm) : "", p.entregueEm ? data(p.entregueEm) : ""];
    return `<ol class="tl">${PASSOS.map(([, rot], i) => {
      const cls = i < atual ? "is-done" : i === atual ? (atual === 3 ? "is-done" : "is-now") : "";
      return `<li class="${cls}"><span class="tl__dot"></span><span class="tl__txt">${rot}${quando[i] && i <= atual ? `<small>${quando[i]}</small>` : ""}</span></li>`;
    }).join("")}</ol>`;
  }

  function aviso(p) {
    if (p.etapa === "aguardando") return `<p class="ped__note">Estamos aguardando a confirmação do pagamento${p.metodo === "boleto" ? " do boleto (pode levar até 3 dias úteis)" : ""}.</p>`;
    if (p.etapa === "cancelado") return `<p class="ped__note">Este pedido foi cancelado ou estornado.</p>`;
    if (p.etapa === "preparando") return `<p class="ped__note">Estamos preparando seu pacote. Você recebe um e-mail com o rastreio assim que ele for postado.</p>`;
    return "";
  }

  function cartao(p) {
    const et = ETAPA[p.etapa] || ETAPA.preparando;
    const itens = p.itens.map(i => `<li><span>${esc(i.titulo)}${i.qtd > 1 ? ` <small>× ${esc(i.qtd)}</small>` : ""}</span><span>${reais(i.preco * i.qtd)}</span></li>`).join("");
    const rastreio = p.rastreio ? `
      <div class="ped__track">
        <div><span class="ped__label">Código de rastreio</span><strong>${esc(p.rastreio.codigo)}</strong></div>
        <a class="btn btn--gold btn--sm" href="${esc(p.rastreio.link)}" target="_blank" rel="noopener"><span>Acompanhar entrega</span></a>
      </div>` : "";
    return `
    <article class="co-step ped">
      <header class="ped__head">
        <div><span class="ped__label">Compra de ${data(p.data)}</span><strong class="ped__total">${reais(p.total)}</strong></div>
        <span class="badge badge--${et.cor}">${et.rotulo}</span>
      </header>
      ${linhaDoTempo(p)}
      ${aviso(p)}
      ${rastreio}
      <ul class="ped__itens">${itens}
        <li class="ped__frete"><span>Frete · ${esc(p.freteServico)}${p.prazoDias ? ` · até ${esc(p.prazoDias)} dias úteis` : ""}</span><span>${reais(p.frete)}</span></li>
      </ul>
      <p class="ped__end"><span class="ped__label">Entrega em</span>${endereco(p.endereco)}</p>
      <p class="ped__pay">Pago com ${esc(METODO[p.metodo] || p.metodo || "")}</p>
    </article>`;
  }

  async function iniciar() {
    const meuPasse = passe(CHAVE);
    if (!meuPasse) return ligarLogin("cliente");
    $("#carregando").hidden = false;
    try {
      const d = await api("/api/meus-pedidos", meuPasse);
      $("#carregando").hidden = true;
      $("#area-sub").innerHTML = `Compras feitas com <strong>${esc(d.email)}</strong>`;
      const sairBt = $("#sair"); sairBt.hidden = false;
      sairBt.onclick = () => { sair(CHAVE); location.reload(); };
      const lista = $("#lista"); lista.hidden = false;
      lista.innerHTML = d.pedidos.length
        ? d.pedidos.map(cartao).join("")
        : `<div class="co-step area-vazio"><p>Ainda não encontramos compras com este e-mail.</p><a class="btn btn--gold" href="index.html#catalogo"><span>Ver os livros</span></a></div>`;
    } catch (e) {
      $("#carregando").hidden = true;
      if (e.status === 401) { sair(CHAVE); return ligarLogin("cliente", e.message); }
      $("#lista").hidden = false;
      $("#lista").innerHTML = `<p class="area-alert">${esc(e.message)}</p>`;
    }
  }
  iniciar();
})();
