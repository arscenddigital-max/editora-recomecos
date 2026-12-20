// Em que etapa está cada pedido (mesma regra para o cliente e para a editora).
"use strict";
const linkRastreio = codigo => `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(codigo)}`;

function etapa(p) {
  if (p.status === "aguardando_pagamento") return "aguardando";
  if (p.status === "pago") {
    if (p.entregue_em) return "entregue";
    if (p.rastreio_codigo) return "enviado";
    return "preparando";
  }
  if (p.status === "estornado" || p.status === "cancelado") return "cancelado";
  return "falhou"; // recusado, erro_pagamento
}

// O que o cliente pode ver do próprio pedido.
function paraCliente(p) {
  return {
    id: p.id,
    data: p.criado_em,
    etapa: etapa(p),
    itens: (Array.isArray(p.itens) ? p.itens : []).map(i => ({ titulo: i.titulo, qtd: i.qtd, preco: Number(i.preco) })),
    subtotal: Number(p.subtotal), frete: Number(p.frete_valor), total: Number(p.total),
    freteServico: p.frete_servico, prazoDias: p.frete_prazo_dias,
    metodo: p.metodo_pagamento,
    endereco: p.endereco,
    enviadoEm: p.enviado_em || null, entregueEm: p.entregue_em || null,
    rastreio: p.rastreio_codigo ? { codigo: p.rastreio_codigo, link: linkRastreio(p.rastreio_codigo) } : null
  };
}

module.exports = { etapa, paraCliente, linkRastreio };
