document.documentElement.classList.add('js');

const MODO_DEMO = true;              // true = pedidos reais NÃO são enviados pelo WhatsApp
const WHATSAPP = '5588992581447';

const $ = (s) => document.querySelector(s);
const reduz = matchMedia('(prefers-reduced-motion:reduce)').matches;
// Suspende o movimento SVG quando a pessoa prefere menos animações.
if (reduz) document.querySelector('.orbit-fx')?.pauseAnimations();
const formatarMoeda = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icone = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const porId = (id) => PRODUTOS.find((p) => p.id === id);
// O carrinho guarda o produto-base e a variante escolhida em cada item.
// Exemplo: {quantidade: 2, opcaoId: 104}; trocar a porção atualiza o preço.
const carrinho = new Map();
const porBase = id => CARDAPIO.find(p => p.id === id);
const variante = (produto, item) => produto.opcoes?.find(o => o.id === item.opcaoId) || produto.opcoes?.[0] || produto;

/* ---------- V7: cardápio simples, escolhas somente no carrinho ---------- */
const normalizarBusca = t => String(t).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
$('#grid').innerHTML = CARDAPIO.map((p, i) => {
  const precoInicial = Math.min(...(p.opcoes || [p]).map(o => o.preco));
  const descricao = p.desc || 'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.';
  return `<article class="card reveal" data-cat="${esc(p.cat || '')}" data-nome="${esc(normalizarBusca([p.nome, ...(p.opcoes || []).map(o => o.opcao)].join(' ')))}" style="--d:${(i%4)*.08}s">
    <div class="foto"><img src="${esc(p.img || IMG_PADRAO)}" alt="Imagem ilustrativa de ${esc(p.nome)}" loading="lazy" decoding="async"></div>
    <h3>${esc(p.nome)}</h3>
    <p class="descricao">${esc(descricao)}</p>
    <div class="rodape-card">
      <div class="preco">${p.opcoes ? '<small>A partir de </small>' : ''}${formatarMoeda(precoInicial)}</div>
      <button type="button" class="adicionar-carrinho" data-id="${p.id}" aria-label="Adicionar ${esc(p.nome)} ao carrinho">${icone('cart')}Adicionar</button>
    </div>
  </article>`;
}).join('');

/* ---------- filtros e busca ---------- */
const cats = [...new Set(CARDAPIO.map((p) => p.cat).filter(Boolean))];
const icCat = {
 'Todos':'star', 'Hambúrgueres':'burger', 'Entradas':'bolt',
 'Sanduíches':'layers', 'Bebidas':'bolt', 'Sucos':'leaf',
 'Sobremesas':'star', 'Adicionais para hambúrgueres':'layers',
 'Adicionais para sanduíches':'layers'
};
let filtro = { cat: 'Todos', q: '' };
$('#chips').innerHTML = cats.length > 1 ? ['Todos', ...cats].map((c) =>
  `<button class="chip" data-cat="${esc(c)}" aria-pressed="${c === 'Todos'}">${icone(icCat[c] || 'burger')}${esc(c)}</button>`).join('') : '';
function aplicarFiltro() {
  let n = 0;
  document.querySelectorAll('.card').forEach((c) => {
    const ok = (filtro.cat === 'Todos' || c.dataset.cat === filtro.cat) && c.dataset.nome.includes(filtro.q);
    c.hidden = !ok; if (ok) { n++; c.classList.add('vis'); }
  });
  $('#nada').hidden = n > 0;
}
$('#chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  filtro.cat = b.dataset.cat;
  document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', c === b));
  aplicarFiltro();
});
$('#busca-btn').addEventListener('click', () => {
  const box = $('#busca'), abrir = box.hidden;
  box.hidden = !abrir; $('#busca-btn').setAttribute('aria-expanded', abrir);
  if (abrir) $('#busca-in').focus(); else { $('#busca-in').value = ''; filtro.q = ''; aplicarFiltro(); }
});
$('#busca-in').addEventListener('input', (e) => {
  filtro.q = normalizarBusca(e.target.value.trim()); aplicarFiltro();
  if (filtro.q) $('#cardapio').scrollIntoView({ behavior: reduz ? 'auto' : 'smooth' });
});

/* ---------- carrinho (lógica única) ---------- */
function pulsar(el) { el.classList.remove('pulso'); void el.offsetWidth; el.classList.add('pulso'); }

function atualizarCarrinho() {
  let total = 0, qtd = 0;
  $('#itens').innerHTML = [...carrinho].map(([id, item]) => {
    const p = porBase(id);
    if (!p) return '';
    const escolhido = variante(p, item);
    const sub = escolhido.preco * item.quantidade;
    total += sub;
    qtd += item.quantidade;
    const opcoes = p.opcoes ? `<label class="opcao-carrinho">${esc(p.rotulo)}
      <select data-opcao-carrinho="${id}" aria-label="${esc(p.rotulo + ' para ' + p.nome)}">
      ${p.opcoes.map(o => `<option value="${o.id}" ${o.id === escolhido.id ? 'selected' : ''}>${esc(o.opcao)} — ${formatarMoeda(o.preco)}</option>`).join('')}
      </select></label>` : '';
    return `<li class="item" data-id="${id}">
      <img src="${esc(p.img || IMG_PADRAO)}" alt="">
      <div class="item-info"><b>${esc(p.nome)}</b>${opcoes}
        <small>Quantidade: ${item.quantidade}</small><span class="vl">${formatarMoeda(sub)}</span>
      </div>
      <div class="ctl"><button data-menos="${id}" aria-label="Diminuir ${esc(p.nome)}">−</button>
        <button data-mais="${id}" aria-label="Aumentar ${esc(p.nome)}">+</button>
        <button class="remover-item" data-id="${id}" aria-label="Remover ${esc(p.nome)}">${icone('trash')}</button>
      </div></li>`;
  }).join('');
  $('#total').textContent = formatarMoeda(total);
  $('#badge').textContent = qtd;
  $('#cnt').textContent = qtd;
  $('#vazio').hidden = qtd > 0;
  $('#limpar').disabled = qtd === 0;
  const wa = $('#finalizar');
  wa.disabled = MODO_DEMO || qtd === 0;
  wa.setAttribute('aria-disabled', String(wa.disabled));
  $('#demo').hidden = !MODO_DEMO;
}

function mudar(id, delta) {
  const p = porBase(id);
  if (!p) return;
  const atual = carrinho.get(id) || {quantidade: 0, opcaoId: p.opcoes?.[0].id ?? id};
  const nova = atual.quantidade + delta;
  if (nova > 0) carrinho.set(id, {...atual, quantidade: nova});
  else carrinho.delete(id);
  atualizarCarrinho();
  pulsar($('#badge'));
  pulsar($('#total'));
}
function remover(id) {
  const li = document.querySelector(`.item[data-id="${id}"]`);
  if (!li) return;
  li.classList.add('saindo');
  setTimeout(() => { carrinho.delete(id); atualizarCarrinho(); pulsar($('#total')); }, 200);
}

// A porção/tipo de pão/versão/tamanho é selecionada dentro do carrinho.
$('#itens').addEventListener('change', e => {
  const select = e.target.closest('[data-opcao-carrinho]');
  if (!select) return;
  const id = Number(select.dataset.opcaoCarrinho);
  const item = carrinho.get(id), p = porBase(id);
  const opcaoId = Number(select.value);
  if (!item || !p?.opcoes?.some(o => o.id === opcaoId)) return;
  carrinho.set(id, {...item, opcaoId});
  atualizarCarrinho();
  pulsar($('#total'));
});

/* ---------- feedback com o Orbi (~1,5 s) ---------- */
function aviso(msg) {
  const t = $('#toast'); $('#toast-txt').textContent = msg;
  t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  clearTimeout(aviso.t); aviso.t = setTimeout(() => t.classList.remove('on'), 1500);
}
function feedbackAdd(btn) {
  btn.classList.add('ok'); const texto = [...btn.childNodes].find((n) => n.nodeType === Node.TEXT_NODE); if (texto) texto.textContent = '✓ Adicionado';
  setTimeout(() => { btn.classList.remove('ok'); if (texto) texto.textContent = 'Adicionar'; }, 1100);
  aviso('Missão cumprida! Produto adicionado.');
  if (reduz) return;
  const a = btn.getBoundingClientRect(), c = $('#abrir-carrinho').getBoundingClientRect();
  const dot = document.createElement('i'); dot.className = 'fly'; document.body.appendChild(dot);
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = c.left + c.width / 2, y1 = c.top + c.height / 2;
  dot.animate([{ transform: `translate(${x0}px,${y0}px)` },
    { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 80}px) scale(1.2)`, offset: .5 },
    { transform: `translate(${x1}px,${y1}px) scale(.3)`, opacity: .4 }],
    { duration: 650, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => { dot.remove(); pulsar($('#badge')); };
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('adicionar-carrinho')) { mudar(+b.dataset.id, 1); feedbackAdd(b); }
  else if (b.classList.contains('remover-item')) remover(+b.dataset.id);
  else if (b.dataset.mais) mudar(+b.dataset.mais, 1);
  else if (b.dataset.menos) (carrinho.get(+b.dataset.menos)?.quantidade === 1 ? remover(+b.dataset.menos) : mudar(+b.dataset.menos, -1));
});
$('#limpar').classList.add('limpar-carrinho');
document.querySelector('.limpar-carrinho').addEventListener('click', () => { carrinho.clear(); atualizarCarrinho(); });

/* WhatsApp: em demonstração nada é enviado */
$('#pedir-hero').addEventListener('click', () => { aviso('Modo demonstração: pedidos reais ainda não são enviados.'); });
$('#finalizar').addEventListener('click', () => {
  if (MODO_DEMO || !carrinho.size) return;
  const linhas = [...carrinho].map(([id, item]) => {
    const p = porBase(id), escolha = variante(p, item);
    const detalhe = p.opcoes ? ` (${p.rotulo}: ${escolha.opcao})` : '';
    return `${item.quantidade}x ${p.nome}${detalhe} - ${formatarMoeda(escolha.preco * item.quantidade)}`;
  });
  const total = [...carrinho].reduce((soma, [id, item]) => soma + variante(porBase(id), item).preco * item.quantidade, 0);
  window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Olá! Quero fazer um pedido:\n${linhas.join('\n')}\nTotal: ${formatarMoeda(total)}`)}`, '_blank', 'noopener');
});

/* ---------- gaveta do carrinho e menu mobile ---------- */
const gaveta = (abrir) => {
  $('#carrinho').classList.toggle('aberto', abrir); $('#overlay').hidden = !abrir;
  $('#abrir-carrinho').setAttribute('aria-expanded', abrir);
};
$('#abrir-carrinho').addEventListener('click', () => matchMedia('(max-width:1100px)').matches ? gaveta(true) : $('#carrinho').scrollIntoView({ behavior: reduz ? 'auto' : 'smooth', block: 'center' }));
$('#fechar-carrinho').addEventListener('click', () => gaveta(false));
$('#overlay').addEventListener('click', () => gaveta(false));
const menu = (abrir) => { $('#nav').classList.toggle('aberto', abrir); $('#menu-btn').setAttribute('aria-expanded', abrir); };
$('#menu-btn').addEventListener('click', () => menu(!$('#nav').classList.contains('aberto')));
$('#nav').addEventListener('click', (e) => e.target.closest('a') && menu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { gaveta(false); menu(false); } });

/* ---------- scroll reveal, link ativo, header e parallax ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vis'); io.unobserve(e.target); } }), { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

const links = [...document.querySelectorAll('.nav a')];
const so = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) links.forEach((a) => a.classList.toggle('ativo', a.hash === '#' + e.target.id));
}), { rootMargin: '-45% 0px -50% 0px' });
['inicio', 'cardapio', 'sobre', 'contato'].forEach((id) => so.observe(document.getElementById(id)));

const topo = $('#topo'), hero = $('#inicio');
let ticking = false;
const onScroll = () => {
  if (ticking) return; ticking = true;
  requestAnimationFrame(() => {
    topo.classList.toggle('rolou', scrollY > 20);
    if (!reduz && scrollY < innerHeight) hero.style.setProperty('--sy', scrollY);
    ticking = false;
  });
};
addEventListener('scroll', onScroll, { passive: true }); onScroll();
if (!reduz && matchMedia('(hover:hover)').matches) {
  hero.addEventListener('pointermove', (e) => hero.style.setProperty('--px', (e.clientX / innerWidth - .5).toFixed(3)));
}

atualizarCarrinho();
