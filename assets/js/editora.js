/* Área da editora: lista de pedidos e ações. */
(function () {
  "use strict";
  const { $, esc, reais, data, METODO, ETAPA, endereco, passe, sair, api, ligarLogin } = window.Area;
  const CHAVE = "recomecos_acesso_editora";
  const FILTROS = [
    ["preparando", "A enviar"],
    ["enviado", "Enviados"],
    ["entregue", "Entregues"],
    ["aguardando", "Aguardando pagamento"],
    ["todos", "Todos"],
    ["falhou", "Não aprovados"]
  ];
  let meuPasse = "", pedidos = [], filtro = "preparando", aberto = null;

  const cpf = v => String(v || "").replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  const tel = v => String(v || "").replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
  function toast(msg, erro) {
    const t = $("#toast"); t.textContent = msg; t.className = "toast" + (erro ? " toast--erro" : ""); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 4200);
  }
  const conta = f => pedidos.filter(p => f === "todos" ? p.etapa !== "falhou" : p.etapa === f).length;

  function desenharFiltros() {
    $("#filtros").innerHTML = FILTROS.map(([f, rot]) =>
      `<button role="tab" class="filtro${f === filtro ? " is-on" : ""}" data-filtro="${f}">${rot}<span>${conta(f)}</span></button>`).join("");
  }

  function blocoEnvio(p) {
    if (p.status !== "pago") return "";
    let me;
    if (p.me_carrinho_id) {
      me = `<p class="adm-ok">✓ No Melhor Envio${p.me_status ? ` · situação: <b>${esc(p.me_status)}</b>` : ""}. <a href="https://melhorenvio.com.br/carrinho" target="_blank" rel="noopener">Abrir carrinho</a></p>`;
    } else {
      me = `<p class="adm-warn">Não está no Melhor Envio${p.me_erro ? `: ${esc(p.me_erro)}` : "."}</p>
            <button class="adm-bt" data-acao="melhor-envio" data-id="${p.id}">Enviar para o carrinho do Melhor Envio</button>`;
    }
    const rastreio = p.rastreio_codigo
      ? `<p>Rastreio: <a href="${esc(p.rastreio_link)}" target="_blank" rel="noopener"><b>${esc(p.rastreio_codigo)}</b></a>${p.rastreio_email_em ? " · e-mail enviado ao cliente" : ""}</p>`
      : `<form class="adm-rastreio" data-id="${p.id}"><input name="codigo" placeholder="Código de rastreio (etiqueta feita à mão)" autocomplete="off" /><button class="adm-bt" type="submit">Salvar e avisar cliente</button></form>`;
    return `
      <div class="adm-box"><h4>Envio</h4>
        <p><b>${esc(p.frete_servico)}</b> · ${reais(p.frete_valor)}${p.frete_prazo_dias ? ` · até ${esc(p.frete_prazo_dias)} dias úteis` : ""}</p>
        ${me}${rastreio}
        <div class="adm-bts">
          <button class="adm-bt adm-bt--claro" data-acao="email-compra" data-id="${p.id}">Reenviar e-mail de compra</button>
          ${p.entregue_em ? "" : `<button class="adm-bt adm-bt--claro" data-acao="entregue" data-id="${p.id}">Marcar como entregue</button>`}
        </div>
      </div>`;
  }

  function linha(p) {
    const et = ETAPA[p.etapa] || ETAPA.preparando;
    const itens = (p.itens || []).map(i => `${i.qtd > 1 ? i.qtd + "× " : ""}${esc(i.titulo)}`).join(", ");
    const e = p.endereco || {};
    const copiar = [p.cliente_nome, `${e.rua}, ${e.numero}${e.complemento ? " - " + e.complemento : ""}`, `${e.bairro} - ${e.cidade}/${e.uf}`, `CEP ${e.cep}`].join("\n");
    return `
    <details class="adm-ped"${aberto === p.id ? " open" : ""} data-id="${p.id}">
      <summary>
        <span class="adm-num">nº ${esc(p.numero)}</span>
        <span class="adm-quem"><b>${esc(p.cliente_nome)}</b><small>${esc(itens)}</small></span>
        <span class="adm-data">${data(p.criado_em, true)}</span>
        <span class="adm-total">${reais(p.total)}</span>
        <span class="badge badge--${et.cor}">${et.rotulo}</span>
      </summary>
      <div class="adm-det">
        <div class="adm-box"><h4>Cliente</h4>
          <p>${esc(p.cliente_nome)}<br>CPF ${esc(cpf(p.cliente_cpf))}<br><a href="mailto:${esc(p.cliente_email)}">${esc(p.cliente_email)}</a><br><a href="https://wa.me/55${esc(p.cliente_telefone)}" target="_blank" rel="noopener">${esc(tel(p.cliente_telefone))}</a> (WhatsApp)</p>
        </div>
        <div class="adm-box"><h4>Entrega</h4>
          <p>${endereco(p.endereco)}</p>
          <button class="adm-link" data-copiar="${esc(copiar)}">Copiar endereço</button>
        </div>
        <div class="adm-box"><h4>Pagamento</h4>
          <p>${esc(METODO[p.metodo_pagamento] || p.metodo_pagamento || "—")} · ${reais(p.total)}<br>Livros ${reais(p.subtotal)} + frete ${reais(p.frete_valor)}${p.mp_payment_id ? `<br><small>Mercado Pago nº ${esc(p.mp_payment_id)}${p.mp_status_detalhe ? ` · ${esc(p.mp_status_detalhe)}` : ""}</small>` : ""}</p>
        </div>
        ${blocoEnvio(p)}
      </div>
    </details>`;
  }

  function desenhar() {
    desenharFiltros();
    const q = $("#busca").value.trim().toLowerCase();
    const sd = q.replace(/\D/g, "");
    const lista = pedidos.filter(p => (filtro === "todos" ? p.etapa !== "falhou" : p.etapa === filtro))
      .filter(p => !q || [p.cliente_nome, p.cliente_email].some(v => String(v || "").toLowerCase().includes(q))
        || (sd && (String(p.cliente_cpf || "").includes(sd) || String(p.numero) === sd)));
    $("#lista").innerHTML = lista.length ? lista.map(linha).join("") : `<p class="area-vazio-txt">Nenhum pedido aqui.</p>`;
  }

  async function carregar() {
    $("#carregando").hidden = false;
    try {
      const d = await api("/api/admin/pedidos", meuPasse);
      pedidos = d.pedidos;
      $("#carregando").hidden = true; $("#painel").hidden = false;
      $("#sair").hidden = false; $("#atualizar").hidden = false;
      if (!conta(filtro) && filtro === "preparando") filtro = "todos";
      desenhar();
    } catch (e) {
      $("#carregando").hidden = true;
      if (e.status === 401) { sair(CHAVE); $("#painel").hidden = true; return ligarLogin("editora", e.message); }
      toast(e.message, true);
    }
  }

  async function acao(id, nome, extra = {}) {
    try {
      const d = await api("/api/admin/acao", meuPasse, { method: "POST", body: JSON.stringify({ id, acao: nome, ...extra }) });
      toast(d.mensagem || "Feito.");
      aberto = id;
      await carregar();
    } catch (e) {
      if (e.status === 401) return carregar();
      toast(e.message, true);
    }
  }

  document.addEventListener("click", async ev => {
    const f = ev.target.closest("[data-filtro]");
    if (f) { filtro = f.dataset.filtro; aberto = null; return desenhar(); }
    const b = ev.target.closest("[data-acao]");
    if (b) {
      if (b.dataset.acao === "entregue" && !confirmarSimples(b)) return;
      b.disabled = true; await acao(b.dataset.id, b.dataset.acao); return;
    }
    const c = ev.target.closest("[data-copiar]");
    if (c) { try { await navigator.clipboard.writeText(c.dataset.copiar); toast("Endereço copiado."); } catch { toast("Não foi possível copiar.", true); } }
  });
  // Confirmação em dois cliques (sem janelas do navegador)
  function confirmarSimples(b) {
    if (b.dataset.conf) return true;
    b.dataset.conf = "1"; b.textContent = "Clique de novo para confirmar";
    setTimeout(() => { delete b.dataset.conf; b.textContent = "Marcar como entregue"; }, 4000);
    return false;
  }
  document.addEventListener("submit", ev => {
    const f = ev.target.closest(".adm-rastreio");
    if (!f) return;
    ev.preventDefault();
    const codigo = f.codigo.value.trim();
    if (codigo.length < 8) return toast("Informe o código de rastreio completo.", true);
    f.querySelector("button").disabled = true;
    acao(f.dataset.id, "rastreio", { codigo });
  });
  document.addEventListener("toggle", ev => { if (ev.target.matches && ev.target.matches(".adm-ped") && ev.target.open) aberto = ev.target.dataset.id; }, true);

  meuPasse = passe(CHAVE);
  $("#busca").addEventListener("input", desenhar);
  $("#sair").onclick = () => { sair(CHAVE); location.reload(); };
  $("#atualizar").onclick = carregar;
  if (!meuPasse) ligarLogin("editora"); else carregar();
})();
