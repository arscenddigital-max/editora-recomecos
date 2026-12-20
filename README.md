# Editora Recomeços — Site institucional

Site estático (HTML + CSS + JavaScript puro), sem dependências e sem etapa de build.
Pronto para publicar na **Vercel** a partir do **GitHub**.

## Estrutura

```
editora-recomecos/
├── index.html              → página principal
├── 404.html                → página de erro
├── favicon.svg
├── vercel.json             → configuração da Vercel
├── robots.txt
└── assets/
    ├── css/style.css       → visual do site (cores da marca no topo do arquivo)
    ├── css/fonts.css       → fontes hospedadas no próprio site
    ├── js/books.js         → CATÁLOGO: títulos, preços, resumos
    ├── js/main.js          → animações e interações
    ├── fonts/              → Cormorant Garamond, Cinzel, Manrope (licença OFL)
    ├── img/                → capas dos livros, logo, imagem de compartilhamento
    └── marca/              → logo em alta resolução (PNG)
```

## Como adicionar um livro novo

1. Coloque a capa em `assets/img/` (de preferência `.webp`, 800 px de largura).
2. Abra `assets/js/books.js`, copie um bloco e altere `titulo`, `autor`, `preco` (ou `precoTexto`), `imagem`, `categoria` e `resumo`.
3. Pronto: o livro aparece sozinho no catálogo. Com `categoria: "lancamento"` ele vai para **Próximos lançamentos**.

A ordem dos livros no site é a ordem em que aparecem no `books.js`.

## Ver o site no computador

No VS Code, instale a extensão **Live Server**, clique com o botão direito em `index.html` → **Open with Live Server**.

## Publicar

```bash
git add .
git commit -m "Descrição da alteração"
git push
```

A Vercel publica automaticamente a cada `git push`.

## Loja (carrinho, frete e pagamento)

- **Carrinho:** `assets/js/loja.js` (fica guardado no navegador do cliente).
- **Checkout:** `checkout.html` + `assets/js/checkout.js` — dados, CEP, frete (Melhor Envio) e pagamento (Mercado Pago · Payment Brick: Pix, cartão e boleto).
- **Servidor:** pasta `api/` (funções da Vercel). Os preços e medidas vêm sempre de `assets/js/books.js`; o servidor recalcula tudo e nunca confia no valor enviado pelo navegador.
- **Pedidos:** tabela `pedidos` no Supabase.

Variáveis na Vercel (Settings → Environment Variables):

| Nome | Para quê |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | gravar os pedidos |
| `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` | pagamento (Mercado Pago) |
| `MP_WEBHOOK_SECRET` | opcional: confere a assinatura do aviso automático |
| `MELHOR_ENVIO_TOKEN`, `MELHOR_ENVIO_AMBIENTE` (`sandbox` ou `producao`), `MELHOR_ENVIO_CEP_ORIGEM`, `MELHOR_ENVIO_EMAIL` | frete |
| `MELHOR_ENVIO_DOCUMENTO` | CPF ou CNPJ do remetente (vai na etiqueta) |
| `CRON_SECRET` | Senha que o agendamento do Supabase usa para chamar `/api/rastreio` |
| `RESEND_API_KEY` | Chave do Resend para enviar os e-mails de pedido (cliente e editora) |
| `EMAIL_AVISO` | (opcional) quem recebe o aviso de venda; vários separados por vírgula. Padrão: editorarecomecos@gmail.com |
| `EMAIL_REMETENTE` | (opcional) remetente. Padrão: `Editora Recomeços <pedidos@editorarecomecos.com>` (domínio verificado no Resend) |

Para um livro aparecer com "Adicionar ao carrinho", ele precisa de `preco` (ou `gratis: true`) no `books.js`.

### E-mails de pedido

Quando um pedido fica **pago** (cartão na hora, ou Pix/boleto confirmados depois), o site envia
um e-mail de confirmação ao cliente e um aviso de venda à editora, uma única vez por pedido.
Precisa da coluna `email_enviado_em` na tabela `pedidos`:

```sql
alter table public.pedidos add column if not exists email_enviado_em timestamptz;
alter table public.pedidos add column if not exists me_carrinho_id text;
alter table public.pedidos add column if not exists me_erro text;
```

### Carrinho do Melhor Envio

No mesmo momento, o envio do pedido pago é colocado no **carrinho do Melhor Envio**
(destinatário, serviço escolhido, pacote e declaração de conteúdo preenchidos).
A etiqueta **não** é paga nem gerada automaticamente: a editora confere, paga e imprime no painel.
Os dados do remetente ficam em `api/_lib/remetente.js`; o CPF/CNPJ na variável `MELHOR_ENVIO_DOCUMENTO`.
Se der errado, o aviso de venda por e-mail diz o motivo e o pedido guarda o erro em `me_erro`.

### E-mail de rastreio ("Seu livro está a caminho")

`/api/rastreio` consulta no Melhor Envio os pedidos pagos que já estão lá e, quando a etiqueta
tem código de rastreio, envia ao cliente o e-mail com o link (uma vez por pedido).
É chamado a cada 2 horas por um agendamento no Supabase (pg_cron) e protegido por `CRON_SECRET`.

```sql
alter table public.pedidos add column if not exists rastreio_codigo text;
alter table public.pedidos add column if not exists rastreio_email_em timestamptz;
```

### Meus pedidos e área da editora

- `/meus-pedidos`: o cliente digita o e-mail e recebe um link de acesso (sem senha, vale 7 dias).
  Os e-mails da compra e do envio trazem o botão "Ver meu pedido" (link válido por 30 dias).
- `/editora`: só o e-mail da editora (`EDITORA_EMAIL`, padrão editorarecomecos@gmail.com) recebe o link (vale 3 dias).
  Lista os pedidos por etapa e permite: reenviar ao carrinho do Melhor Envio, informar rastreio de etiqueta feita à mão,
  reenviar o e-mail de compra e marcar como entregue.
- O agendamento de `/api/rastreio` também marca "Enviado" e "Entregue" pela situação no Melhor Envio.

```sql
alter table public.pedidos add column if not exists me_status text;
alter table public.pedidos add column if not exists enviado_em timestamptz;
alter table public.pedidos add column if not exists entregue_em timestamptz;
```
