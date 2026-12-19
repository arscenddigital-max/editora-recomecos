// POST /api/pedido — cria o pedido no banco e o pagamento no Mercado Pago.
// O servidor recalcula tudo (preços e frete): nunca confia em valores vindos do navegador.
"use strict";
const crypto = require("crypto");
const { json, tratarErro, lerCorpo, ErroCliente, soDigitos, texto, cpfValido, emailValido, urlDoSite, centavosParaReais } = require("./_lib/util");
const { montarItens, subtotalCentavos } = require("./_lib/catalogo");
const { cotar } = require("./_lib/melhorenvio");
const { criarPedido, atualizarPedido } = require("./_lib/supabase");
const mp = require("./_lib/mercadopago");
const { seFoiPago } = require("./_lib/email");

function validarCliente(c = {}) {
  const nome = texto(c.nome, 100).replace(/\s+/g, " ");
  if (nome.split(" ").length < 2) throw new ErroCliente("Informe seu nome completo (nome e sobrenome).");
  const email = texto(c.email, 120).toLowerCase();
  if (!emailValido(email)) throw new ErroCliente("Informe um e-mail válido.");
  const cpf = soDigitos(c.cpf);
  if (!cpfValido(cpf)) throw new ErroCliente("CPF inválido. Confira os números.");
  const telefone = soDigitos(c.telefone);
  if (telefone.length < 10 || telefone.length > 11) throw new ErroCliente("Informe um celular com DDD.");
  return { nome, email, cpf, telefone };
}

function validarEndereco(e = {}) {
  const end = {
    cep: soDigitos(e.cep),
    rua: texto(e.rua, 120),
    numero: texto(e.numero, 20),
    complemento: texto(e.complemento, 60),
    bairro: texto(e.bairro, 80),
    cidade: texto(e.cidade, 80),
    uf: texto(e.uf, 2).toUpperCase()
  };
  if (end.cep.length !== 8) throw new ErroCliente("Informe um CEP válido.");
  if (!end.rua || !end.numero || !end.bairro || !end.cidade || end.uf.length !== 2)
    throw new ErroCliente("Preencha o endereço completo (rua, número, bairro, cidade e estado).");
  return end;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { erro: "Use POST." });
  let pedido = null;
  try {
    const corpo = await lerCorpo(req);
    const cliente = validarCliente(corpo.cliente);
    const endereco = validarEndereco(corpo.endereco);
    const itens = montarItens(corpo.itens);
    const form = corpo.pagamento || {};
    const metodoId = texto(form.payment_method_id, 40);
    if (!metodoId) throw new ErroCliente("Escolha uma forma de pagamento.");

    // Frete: recalcula e confere a opção escolhida
    const opcoes = await cotar(endereco.cep, itens);
    const frete = opcoes.find(o => o.id === Number(corpo.freteId));
    if (!frete) throw new ErroCliente("A opção de frete mudou. Escolha o frete novamente.");

    const subtotal = subtotalCentavos(itens);
    const total = subtotal + frete.centavos;
    const metodo = metodoId === "pix" ? "pix" : form.token ? "cartao" : "boleto";

    // 1) Grava o pedido
    pedido = await criarPedido({
      status: "aguardando_pagamento",
      cliente_nome: cliente.nome,
      cliente_email: cliente.email,
      cliente_cpf: cliente.cpf,
      cliente_telefone: cliente.telefone,
      endereco,
      itens: itens.map(i => ({ id: i.id, titulo: i.titulo, qtd: i.qtd, preco: centavosParaReais(i.precoCentavos) })),
      subtotal: centavosParaReais(subtotal),
      frete_valor: centavosParaReais(frete.centavos),
      frete_servico: `${frete.empresa} ${frete.nome}`.trim(),
      frete_servico_id: frete.id,
      frete_prazo_dias: frete.prazoDias,
      total: centavosParaReais(total),
      metodo_pagamento: metodo
    });

    // 2) Cria o pagamento no Mercado Pago
    const [primeiro, ...resto] = cliente.nome.split(" ");
    const pagador = {
      email: cliente.email,
      first_name: primeiro,
      last_name: resto.join(" "),
      identification: { type: "CPF", number: cliente.cpf }
    };
    if (metodo === "cartao" && form.payer && form.payer.identification && form.payer.identification.number) {
      pagador.identification = { type: texto(form.payer.identification.type, 10) || "CPF", number: soDigitos(form.payer.identification.number) };
    }
    if (metodo === "boleto") {
      pagador.address = {
        zip_code: endereco.cep, street_name: endereco.rua, street_number: endereco.numero,
        neighborhood: endereco.bairro, city: endereco.cidade, federal_unit: endereco.uf
      };
    }

    const site = urlDoSite(req);
    const corpoMP = {
      transaction_amount: centavosParaReais(total),
      description: `Editora Recomeços — pedido ${pedido.numero}`,
      payment_method_id: metodoId,
      payer: pagador,
      external_reference: pedido.id,
      statement_descriptor: "RECOMECOS",
      additional_info: {
        items: itens.map(i => ({ id: i.id, title: i.titulo, quantity: i.qtd, unit_price: centavosParaReais(i.precoCentavos), category_id: "books" })),
        payer: { first_name: primeiro, last_name: resto.join(" "), phone: { area_code: cliente.telefone.slice(0, 2), number: cliente.telefone.slice(2) } },
        shipments: { receiver_address: { zip_code: endereco.cep, street_name: endereco.rua, street_number: endereco.numero, city_name: endereco.cidade, state_name: endereco.uf } }
      }
    };
    if (site.startsWith("https://")) corpoMP.notification_url = `${site}/api/webhook-mp`;
    if (metodo === "cartao") {
      corpoMP.token = texto(form.token, 200);
      corpoMP.installments = Math.max(1, Math.min(12, Number(form.installments) || 1));
      if (form.issuer_id) corpoMP.issuer_id = String(form.issuer_id);
    }

    const r = await mp.criarPagamento(corpoMP, crypto.createHash("sha256").update(pedido.id).digest("hex"));
    if (!r.ok) {
      console.error("[pedido] Mercado Pago recusou a criação:", r.status, JSON.stringify(r.dados).slice(0, 500));
      await atualizarPedido(pedido.id, { status: "erro_pagamento", mp_status_detalhe: String(r.dados.message || r.status) });
      throw new ErroCliente("Não foi possível processar o pagamento. Confira os dados e tente novamente.", 402);
    }

    const pg = r.dados;
    const status = mp.statusDoPedido(pg.status);
    const atualizado = await atualizarPedido(pedido.id, {
      status,
      mp_payment_id: String(pg.id),
      mp_status: pg.status,
      mp_status_detalhe: pg.status_detail
    });
    await seFoiPago(atualizado);

    const resposta = { pedido: pedido.id, numero: pedido.numero, status, metodo, total: centavosParaReais(total) };
    if (status === "recusado") resposta.mensagem = mp.motivoRecusa(pg.status_detail);
    const tx = pg.point_of_interaction && pg.point_of_interaction.transaction_data;
    if (metodo === "pix" && tx) {
      resposta.pix = { codigo: tx.qr_code, imagem: tx.qr_code_base64, link: tx.ticket_url, expira: pg.date_of_expiration || null };
    }
    if (metodo === "boleto") {
      resposta.boleto = {
        link: (pg.transaction_details && pg.transaction_details.external_resource_url) || null,
        codigo: (pg.barcode && pg.barcode.content) || (pg.transaction_details && pg.transaction_details.digitable_line) || null,
        vencimento: pg.date_of_expiration || null
      };
    }
    json(res, 200, resposta);
  } catch (err) {
    tratarErro(res, err, "pedido");
  }
};
