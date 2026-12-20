/* =========================================================
   CHECKOUT — dados do cliente, frete (Melhor Envio) e
   pagamento (Mercado Pago · Payment Brick), tudo na página.
   ========================================================= */
(() => {
  "use strict";
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const C = window.Carrinho;
  const reais = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const dig = v => String(v || "").replace(/\D/g, "");
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const WHATS = `https://wa.me/${window.WHATS_NUMERO || "5521981814835"}`;
  const PARCELAS_MAX = Math.max(1, Math.min(12, Number((window.LOJA || {}).parcelasMax) || 6));

  const estado = { cliente: null, endereco: null, frete: null, opcoes: [], config: null, brick: null, cepCotado: "" };

  /* ---------- máscaras ---------- */
  const mascaras = {
    cpf: v => dig(v).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2"),
    tel: v => { const d = dig(v).slice(0, 11); return d.length <= 10 ? d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2") : d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2"); },
    cep: v => dig(v).slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2")
  };
  [["#f-cpf", "cpf"], ["#f-tel", "tel"], ["#f-cep", "cep"]].forEach(([s, m]) => {
    const el = $(s);
    el.addEventListener("input", () => { el.value = mascaras[m](el.value); });
  });

  const cpfValido = valor => {
    const c = dig(valor);
    if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
    for (const t of [9, 10]) {
      let s = 0;
      for (let i = 0; i < t; i++) s += Number(c[i]) * (t + 1 - i);
      if (((s * 10) % 11) % 10 !== Number(c[t])) return false;
    }
    return true;
  };

  const erro = (input, msg) => {
    input.setAttribute("aria-invalid", msg ? "true" : "false");
    const e = input.closest(".co-field")?.querySelector(".co-err");
    if (e) e.textContent = msg || "";
    return !msg;
  };

  /* ---------- resumo do pedido ---------- */
  function desenharResumo() {
    const itens = C.itens();
    $("#co-items").innerHTML = itens.map(i => {
      const c = C.centavos(i.livro);
      return `<li><img src="${esc(i.livro.imagem)}" alt="" /><span class="t">${esc(i.livro.titulo)}<small>${i.qtd} × ${c === 0 ? "gratuito" : reais(c)}</small></span><span class="v">${c === 0 ? "R$ 0,00" : reais(c * i.qtd)}</span></li>`;
    }).join("");
    const sub = C.subtotalCentavos();
    $("#t-sub").textContent = reais(sub);
    $("#t-frete").textContent = estado.frete ? reais(estado.frete.centavos) : "a calcular";
    $("#t-total").textContent = reais(sub + (estado.frete ? estado.frete.centavos : 0));
  }
  const totalCentavos = () => C.subtotalCentavos() + (estado.frete ? estado.frete.centavos : 0);

  /* ---------- etapas ---------- */
  function etapa(nome, situacao) {
    const sec = $(`#step-${nome}`);
    sec.classList.toggle("is-locked", situacao === "bloqueada");
    sec.classList.toggle("is-done", situacao === "feita");
    const corpo = $(".co-step__body", sec);
    const resumo = $(`#sum-${nome}`);
    const editar = $(`[data-edit="${nome}"]`);
    if (situacao === "feita") { corpo.style.display = "none"; if (resumo) resumo.hidden = false; if (editar) editar.hidden = false; }
    else { corpo.style.display = ""; if (resumo) resumo.hidden = true; if (editar) editar.hidden = true; }
  }

  /* 1. Dados */
  $("#form-dados").addEventListener("submit", e => {
    e.preventDefault();
    const nome = $("#f-nome"), email = $("#f-email"), tel = $("#f-tel"), cpf = $("#f-cpf");
    const n = nome.value.trim().replace(/\s+/g, " ");
    let ok = erro(nome, n.split(" ").length >= 2 ? "" : "Informe nome e sobrenome.");
    ok = erro(email, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim()) ? "" : "Informe um e-mail válido.") && ok;
    ok = erro(tel, [10, 11].includes(dig(tel.value).length) ? "" : "Informe o celular com DDD.") && ok;
    ok = erro(cpf, cpfValido(cpf.value) ? "" : "CPF inválido. Confira os números.") && ok;
    if (!ok) return $("[aria-invalid=true]", e.target)?.focus();
    estado.cliente = { nome: n, email: email.value.trim(), telefone: dig(tel.value), cpf: dig(cpf.value) };
    try { sessionStorage.setItem("recomecos_cliente", JSON.stringify(estado.cliente)); } catch {}
    $("#sum-dados").innerHTML = `<strong>${esc(n)}</strong> · ${esc(estado.cliente.email)} · ${esc(tel.value)}`;
    etapa("dados", "feita");
    etapa("entrega", "aberta");
    desmontarBrick();
    etapa("pagamento", "bloqueada");
    $("#f-cep").focus();
  });

  /* 2. Entrega: CEP -> endereço (ViaCEP) e frete (Melhor Envio) */
  async function buscarEndereco(cep) {
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      if (d.erro) return erro($("#f-cep"), "CEP não encontrado. Confira os números.");
      erro($("#f-cep"), "");
      if (d.logradouro) $("#f-rua").value = d.logradouro;
      if (d.bairro) $("#f-bairro").value = d.bairro;
      if (d.localidade) $("#f-cidade").value = d.localidade;
      if (d.uf) $("#f-uf").value = d.uf;
      (d.logradouro ? $("#f-num") : $("#f-rua")).focus();
    } catch { /* sem internet para o ViaCEP: o cliente preenche à mão */ }
  }

  async function cotarFrete(cep) {
    const area = $("#ship-area");
    estado.frete = null; desenharResumo();
    area.innerHTML = `<p class="co-loading">Calculando o frete…</p>`;
    try {
      const r = await fetch("api/frete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cep, itens: C.itens().map(i => ({ id: i.id, qtd: i.qtd })) })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro || "Não foi possível calcular o frete.");
      estado.opcoes = d.opcoes;
      estado.cepCotado = cep;
      area.innerHTML = `<div class="ship-list" role="radiogroup" aria-label="Opções de frete">${d.opcoes.map((o, i) => `
        <label class="ship">
          <input type="radio" name="frete" value="${o.id}" ${i === 0 ? "checked" : ""} />
          <span class="ship__radio"></span>
          ${o.logo ? `<img class="ship__logo" src="${esc(o.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : ""}
          <span class="ship__info"><span class="ship__name">${esc(o.empresa)} ${esc(o.nome)}</span><br /><span class="ship__time">${o.prazoDias ? `Chega em até ${o.prazoDias} ${o.prazoDias === 1 ? "dia útil" : "dias úteis"}` : "Prazo informado no envio"}</span></span>
          <span class="ship__price">${reais(o.centavos)}</span>
        </label>`).join("")}</div>`;
      estado.frete = d.opcoes[0];
      desenharResumo();
      mostrarParcelas().then(() => { if (!estado.brick) $("#installments").hidden = true; });
    } catch (err) {
      estado.opcoes = [];
      area.innerHTML = `<div class="co-alert">${esc(err.message)} Se preferir, <a href="${WHATS}" target="_blank" rel="noopener">fale conosco pelo WhatsApp</a>.</div>`;
    }
  }

  $("#f-cep").addEventListener("input", () => {
    const cep = dig($("#f-cep").value);
    if (cep.length === 8 && cep !== estado.cepCotado) { buscarEndereco(cep); cotarFrete(cep); }
  });
  $("#ship-area").addEventListener("change", e => {
    if (e.target.name !== "frete") return;
    estado.frete = estado.opcoes.find(o => o.id === Number(e.target.value)) || null;
    desenharResumo();
    mostrarParcelas();
  });

  $("#form-entrega").addEventListener("submit", e => {
    e.preventDefault();
    const campos = { cep: $("#f-cep"), rua: $("#f-rua"), numero: $("#f-num"), bairro: $("#f-bairro"), cidade: $("#f-cidade"), uf: $("#f-uf") };
    let ok = erro(campos.cep, dig(campos.cep.value).length === 8 ? "" : "Informe o CEP.");
    for (const k of ["rua", "numero", "bairro", "cidade", "uf"]) ok = erro(campos[k], campos[k].value.trim() ? "" : "Obrigatório.") && ok;
    if (!ok) return $("[aria-invalid=true]", e.target)?.focus();
    if (!estado.frete) {
      $("#ship-area").scrollIntoView({ behavior: "smooth", block: "center" });
      if (dig(campos.cep.value).length === 8 && !estado.opcoes.length) cotarFrete(dig(campos.cep.value));
      return;
    }
    estado.endereco = {
      cep: dig(campos.cep.value), rua: campos.rua.value.trim(), numero: campos.numero.value.trim(),
      complemento: $("#f-comp").value.trim(), bairro: campos.bairro.value.trim(), cidade: campos.cidade.value.trim(), uf: campos.uf.value
    };
    const end = estado.endereco;
    $("#sum-entrega").innerHTML = `${esc(end.rua)}, ${esc(end.numero)}${end.complemento ? " – " + esc(end.complemento) : ""} · ${esc(end.bairro)}, ${esc(end.cidade)}/${esc(end.uf)} · <strong>${esc(estado.frete.empresa)} ${esc(estado.frete.nome)} — ${reais(estado.frete.centavos)}</strong>`;
    etapa("entrega", "feita");
    etapa("pagamento", "aberta");
    alertaPagamento("");
    montarBrick();
    $("#step-pagamento").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $$("[data-edit]").forEach(b => b.addEventListener("click", () => {
    const qual = b.dataset.edit;
    desmontarBrick();
    etapa("pagamento", "bloqueada");
    if (qual === "dados") { etapa("dados", "aberta"); etapa("entrega", estado.endereco ? "feita" : "bloqueada"); }
    else etapa("entrega", "aberta");
  }));

  /* ---------- Simulação de parcelamento (antes de digitar o cartão) ---------- */
  // O Mercado Pago calcula as parcelas a partir do total; mostramos a tabela
  // já na tela, para o cliente saber as opções antes de preencher o cartão.
  let parcelasCache = { total: 0, lista: null };
  // Simulação pela tabela de acréscimos de books.js (LOJA.jurosParcelas).
  function parcelasDaTabela(totalReais) {
    const tabela = (window.LOJA || {}).jurosParcelas;
    if (!tabela || typeof tabela !== "object") return null;
    const base = Math.round(totalReais * 100);
    const lista = [];
    for (let n = 1; n <= PARCELAS_MAX; n++) {
      const pct = n === 1 ? 0 : Number(tabela[n]);
      if (n > 1 && !(pct >= 0)) continue;
      const totalC = Math.round(base * (1 + pct / 100));
      lista.push({ n, valor: Math.ceil(totalC / n) / 100, total: totalC / 100, semJuros: pct === 0, pct });
    }
    return lista;
  }
  async function buscarParcelas(totalReais) {
    const daTabela = parcelasDaTabela(totalReais);
    if (daTabela && daTabela.length) return daTabela;
    if (parcelasCache.total === totalReais && parcelasCache.lista) return parcelasCache.lista;
    const pk = estado.config && estado.config.mpPublicKey;
    if (!pk) return null;
    try {
      const url = `https://api.mercadopago.com/v1/payment_methods/installments?public_key=${encodeURIComponent(pk)}&amount=${totalReais.toFixed(2)}&payment_method_id=master&locale=pt-BR`;
      const r = await fetch(url);
      if (!r.ok) return null;
      const d = await r.json();
      const custos = (d[0] && d[0].payer_costs) || [];
      const lista = custos
        .filter(c => c.installments >= 1 && c.installments <= PARCELAS_MAX)
        .map(c => ({ n: c.installments, valor: c.installment_amount, total: c.total_amount, semJuros: Number(c.installment_rate) === 0 }));
      parcelasCache = { total: totalReais, lista };
      return lista;
    } catch { return null; }
  }
  const fmt = v => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  async function mostrarParcelas() {
    const box = $("#installments"), linha = $("#t-parcel");
    const total = totalCentavos() / 100;
    const lista = await buscarParcelas(total);
    if (!lista || !lista.length) {
      box.innerHTML = `<p class="installments__title"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/></svg><span>Parcele em até ${PARCELAS_MAX}x no cartão de crédito</span></p><p class="installments__note">As parcelas aparecem assim que você digitar o número do cartão.</p>`;
      box.hidden = false; linha.hidden = true; return;
    }
    const maior = lista[lista.length - 1];
    const semJurosMax = [...lista].reverse().find(p => p.semJuros && p.n > 1);
    const destaque = semJurosMax
      ? `Parcele em até <strong>${semJurosMax.n}x de ${fmt(semJurosMax.valor)} sem juros</strong>`
      : `Parcele em até <strong>${maior.n}x de ${fmt(maior.valor)}</strong>`;
    box.innerHTML = `
      <p class="installments__title"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/></svg><span>${destaque} no cartão de crédito</span></p>
      <ul class="installments__list">${lista.map(p => `<li><span>${p.n}x de <b>${fmt(p.valor)}</b></span><span class="${p.semJuros ? "is-free" : ""}">${p.n === 1 ? "à vista" : p.semJuros ? "sem juros" : `total ${fmt(p.total)}`}</span></li>`).join("")}</ul>
      <p class="installments__note">À vista no cartão, Pix ou boleto, sem acréscimo. Parcelado tem acréscimo do Mercado Pago, já incluído nos valores acima. Escolha as parcelas logo abaixo, depois de digitar o cartão.</p>`;
    box.hidden = false;
    linha.innerHTML = semJurosMax
      ? `ou até <strong>${semJurosMax.n}x de ${fmt(semJurosMax.valor)} sem juros</strong> no cartão`
      : `ou até <strong>${maior.n}x de ${fmt(maior.valor)}</strong> no cartão`;
    linha.hidden = false;
  }

  /* 3. Pagamento (Mercado Pago · Payment Brick) */
  function carregarSDK() {
    if (window.MercadoPago) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement("script");
      s.src = "https://sdk.mercadopago.com/js/v2";
      s.onload = ok; s.onerror = () => falha(new Error("Não foi possível carregar o Mercado Pago."));
      document.head.appendChild(s);
    });
  }
  function desmontarBrick() {
    try { estado.brick?.unmount(); } catch {}
    estado.brick = null;
    $("#payment-brick").innerHTML = "";
    $("#installments").hidden = true;
  }
  function alertaPagamento(msg) {
    $("#pay-alert").innerHTML = msg ? `<div class="co-alert" role="alert">${msg}</div>` : "";
  }

  async function montarBrick() {
    desmontarBrick();
    const cfg = estado.config;
    if (!cfg || !cfg.pronto || !cfg.pronto.pagamento || !cfg.mpPublicKey) {
      return alertaPagamento(`O pagamento pelo site ainda está sendo configurado. Por enquanto, <a href="${WHATS}" target="_blank" rel="noopener">finalize seu pedido pelo WhatsApp</a>.`);
    }
    mostrarParcelas();
    $("#payment-brick").innerHTML = `<p class="co-loading">Carregando formas de pagamento…</p>`;
    try {
      await carregarSDK();
      $("#payment-brick").innerHTML = "";
      const mp = new window.MercadoPago(cfg.mpPublicKey, { locale: "pt-BR" });
      const [primeiro, ...resto] = estado.cliente.nome.split(" ");
      const end = estado.endereco;
      estado.brick = await mp.bricks().create("payment", "payment-brick", {
        initialization: {
          amount: totalCentavos() / 100,
          payer: {
            firstName: primeiro, lastName: resto.join(" "), email: estado.cliente.email,
            identification: { type: "CPF", number: estado.cliente.cpf },
            address: { zipCode: end.cep, federalUnit: end.uf, city: end.cidade, neighborhood: end.bairro, streetName: end.rua, streetNumber: end.numero, complement: end.complemento }
          }
        },
        customization: {
          paymentMethods: { bankTransfer: "all", creditCard: "all", debitCard: "all", ticket: "all", maxInstallments: PARCELAS_MAX },
          visual: {
            style: {
              theme: "default",
              customVariables: { baseColor: "#0B1F45", baseColorFirstVariant: "#16305F", baseColorSecondVariant: "#C9A04E", borderRadiusMedium: "10px", borderRadiusLarge: "14px" }
            }
          }
        },
        callbacks: {
          onReady: () => {},
          onError: err => console.error("[Mercado Pago]", err),
          onSubmit: ({ selectedPaymentMethod, formData }) => enviarPedido(selectedPaymentMethod, formData)
        }
      });
    } catch (err) {
      console.error(err);
      $("#payment-brick").innerHTML = "";
      alertaPagamento(`Não conseguimos carregar o pagamento agora. Atualize a página ou <a href="${WHATS}" target="_blank" rel="noopener">fale conosco pelo WhatsApp</a>.`);
    }
  }

  async function enviarPedido(metodo, formData) {
    alertaPagamento("");
    let d;
    try {
      const r = await fetch("api/pedido", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cliente: estado.cliente, endereco: estado.endereco, freteId: estado.frete.id,
          itens: C.itens().map(i => ({ id: i.id, qtd: i.qtd })),
          metodo, pagamento: formData
        })
      });
      d = await r.json();
      if (!r.ok) throw new Error(d.erro || "Não foi possível concluir o pagamento.");
    } catch (err) {
      alertaPagamento(esc(err.message));
      montarBrick();
      throw err;
    }
    if (d.status === "recusado") {
      alertaPagamento(`<strong>Pagamento não aprovado.</strong> ${esc(d.mensagem || "")}`);
      montarBrick();
      $("#step-pagamento").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    // Pedido criado: limpa o carrinho e mostra o resultado
    C.limpar();
    mostrarResultado(d);
  }

  /* ---------- tela final ---------- */
  let consulta = null;
  function mostrarResultado(d) {
    desmontarBrick();
    $("#co-grid").hidden = true;
    $(".co-title").textContent = d.status === "pago" ? "Obrigado pela compra!" : "Quase lá!";
    $(".co-sub").hidden = true;
    const box = $("#co-result");
    box.hidden = false;
    const num = `<span class="co-order">PEDIDO Nº ${esc(d.numero)}</span>`;
    const voltar = `<a class="btn btn--gold" href="index.html"><span>Voltar ao site</span></a><p class="co-result__more"><a href="meus-pedidos">Acompanhar em Meus pedidos</a></p>`;

    if (d.status === "pago") {
      box.innerHTML = `<div class="co-result">${num}<div class="co-result__icon co-result__icon--ok">✔</div>
        <h2>Pagamento aprovado!</h2>
        <p>Recebemos seu pedido de <strong>${reais(Math.round(d.total * 100))}</strong>. Você vai receber a confirmação no e-mail <strong>${esc(estado.cliente.email)}</strong> e o código de rastreio quando o livro for enviado.</p>
        ${voltar}</div>`;
    } else if (d.pix) {
      box.innerHTML = `<div class="co-result">${num}<div class="co-result__icon co-result__icon--wait">⏳</div>
        <h2>Pague com Pix para concluir</h2>
        <p>Abra o app do seu banco, escolha <strong>Pix → Ler QR Code</strong> ou <strong>Pix copia e cola</strong>. Total: <strong>${reais(Math.round(d.total * 100))}</strong></p>
        <div class="pix-box">
          ${d.pix.imagem ? `<img src="data:image/png;base64,${esc(d.pix.imagem)}" alt="QR Code do Pix" />` : ""}
          <div class="pix-code"><input id="pix-code" readonly value="${esc(d.pix.codigo)}" aria-label="Código Pix copia e cola" /><button class="btn btn--navy btn--sm" id="pix-copy"><span>Copiar</span></button></div>
        </div>
        <p class="pix-wait" id="pix-wait">Aguardando o pagamento… esta tela atualiza sozinha.</p>
        <p style="font-size:13px;margin-top:10px">Pode fechar esta página: assim que o Pix for confirmado, seu pedido segue para envio.</p>
        </div>`;
      $("#pix-copy").addEventListener("click", async () => {
        const inp = $("#pix-code");
        try { await navigator.clipboard.writeText(inp.value); } catch { inp.select(); document.execCommand("copy"); }
        $("#pix-copy span").textContent = "Copiado!";
        setTimeout(() => ($("#pix-copy span").textContent = "Copiar"), 2000);
      });
      acompanhar(d);
    } else if (d.boleto) {
      box.innerHTML = `<div class="co-result">${num}<div class="co-result__icon co-result__icon--wait">🧾</div>
        <h2>Boleto gerado</h2>
        <p>Pague até o vencimento. A compensação leva até 2 dias úteis; depois disso, seu pedido segue para envio. Total: <strong>${reais(Math.round(d.total * 100))}</strong></p>
        ${d.boleto.codigo ? `<div class="pix-box"><div class="pix-code"><input id="pix-code" readonly value="${esc(d.boleto.codigo)}" aria-label="Linha digitável do boleto" /><button class="btn btn--navy btn--sm" id="pix-copy"><span>Copiar</span></button></div></div>` : ""}
        ${d.boleto.link ? `<a class="btn btn--gold" href="${esc(d.boleto.link)}" target="_blank" rel="noopener"><span>Abrir o boleto</span></a>` : ""}
        </div>`;
      $("#pix-copy")?.addEventListener("click", async () => { try { await navigator.clipboard.writeText($("#pix-code").value); $("#pix-copy span").textContent = "Copiado!"; } catch { $("#pix-code").select(); } });
    } else {
      box.innerHTML = `<div class="co-result">${num}<div class="co-result__icon co-result__icon--wait">⏳</div>
        <h2>Pagamento em análise</h2>
        <p>O Mercado Pago está analisando o pagamento. Avisaremos por e-mail assim que for aprovado.</p>${voltar}</div>`;
      acompanhar(d);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function acompanhar(d) {
    clearInterval(consulta);
    let tentativas = 0;
    consulta = setInterval(async () => {
      if (++tentativas > 180) return clearInterval(consulta); // ~15 minutos
      try {
        const r = await fetch(`api/status?pedido=${encodeURIComponent(d.pedido)}`);
        const s = await r.json();
        if (s.status === "pago") { clearInterval(consulta); mostrarResultado({ ...d, status: "pago", pix: null }); }
        else if (s.status === "cancelado" || s.status === "recusado") {
          clearInterval(consulta);
          const w = $("#pix-wait"); if (w) w.textContent = "Este pagamento expirou ou foi cancelado. Faça o pedido novamente.";
        }
      } catch {}
    }, 5000);
  }

  /* ---------- início ---------- */
  async function iniciar() {
    if (!C.quantidade()) { $("#co-empty").hidden = false; return; }
    $("#co-grid").hidden = false;
    desenharResumo();
    C.aoMudar(desenharResumo);
    $("#co-box").addEventListener("click", e => { if (e.target.closest("h2")) e.currentTarget.classList.toggle("is-open"); });
    try {
      const salvo = JSON.parse(sessionStorage.getItem("recomecos_cliente") || "null");
      if (salvo) { $("#f-nome").value = salvo.nome || ""; $("#f-email").value = salvo.email || ""; $("#f-tel").value = mascaras.tel(salvo.telefone); $("#f-cpf").value = mascaras.cpf(salvo.cpf); }
    } catch {}
    try {
      estado.config = await (await fetch("api/config")).json();
      if (estado.config.modoTeste) $("#co-test").hidden = false;
    } catch { estado.config = null; }
  }
  iniciar();
})();
