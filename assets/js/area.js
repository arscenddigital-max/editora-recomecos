/* Funções comuns às páginas "Meus pedidos" e "Área da editora". */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reais = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const data = (v, comHora) => v ? new Date(v).toLocaleDateString("pt-BR", comHora
    ? { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "long", year: "numeric" }) : "";
  const METODO = { pix: "Pix", cartao: "Cartão de crédito", boleto: "Boleto" };
  const ETAPA = {
    aguardando: { rotulo: "Aguardando pagamento", cor: "wait" },
    preparando: { rotulo: "Preparando envio", cor: "prep" },
    enviado: { rotulo: "Enviado", cor: "sent" },
    entregue: { rotulo: "Entregue", cor: "done" },
    cancelado: { rotulo: "Cancelado", cor: "off" },
    falhou: { rotulo: "Pagamento não aprovado", cor: "off" }
  };
  const endereco = e => {
    e = e || {};
    const cep = String(e.cep || "").replace(/^(\d{5})(\d{3})$/, "$1-$2");
    return `${esc(e.rua)}, ${esc(e.numero)}${e.complemento ? " – " + esc(e.complemento) : ""}<br>${esc(e.bairro)} · ${esc(e.cidade)}/${esc(e.uf)} · CEP ${esc(cep)}`;
  };

  // O passe chega no link (#acesso=...), fica guardado neste navegador e sai da barra de endereço.
  function passe(chave) {
    const m = location.hash.match(/acesso=([^&]+)/);
    if (m) {
      try { localStorage.setItem(chave, decodeURIComponent(m[1])); } catch {}
      history.replaceState(null, "", location.pathname + location.search);
      return decodeURIComponent(m[1]);
    }
    try { return localStorage.getItem(chave) || ""; } catch { return ""; }
  }
  function sair(chave) { try { localStorage.removeItem(chave); } catch {} }

  async function api(url, passeAtual, opcoes = {}) {
    const r = await fetch(url, {
      ...opcoes,
      headers: { "Content-Type": "application/json", ...(passeAtual ? { Authorization: `Bearer ${passeAtual}` } : {}) }
    });
    let d = {};
    try { d = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(d.erro || "Não foi possível carregar agora. Tente de novo."); e.status = r.status; throw e; }
    return d;
  }

  // Formulário "Receber link"
  function ligarLogin(area, aviso) {
    const box = $("#login"), form = $("#form-login"), campo = $("#l-email"), err = form.querySelector(".co-err");
    box.hidden = false;
    const al = $("#login-aviso");
    al.hidden = !aviso; al.textContent = aviso || "";
    form.onsubmit = async ev => {
      ev.preventDefault();
      const email = campo.value.trim();
      err.textContent = "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = "Informe um e-mail válido."; campo.focus(); return; }
      const bt = form.querySelector("button"); bt.disabled = true;
      try {
        await api("/api/acesso", "", { method: "POST", body: JSON.stringify({ email, area }) });
        form.hidden = true; al.hidden = true; $("#login-ok").hidden = false;
      } catch (e) { err.textContent = e.message; }
      finally { bt.disabled = false; }
    };
  }

  // Link novo aberto na mesma aba (só muda o #acesso): recarrega para usar o passe novo.
  window.addEventListener("hashchange", () => { if (/acesso=/.test(location.hash)) location.reload(); });

  window.Area = { $, esc, reais, data, METODO, ETAPA, endereco, passe, sair, api, ligarLogin };
})();
