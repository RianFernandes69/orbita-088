import { $, icone, reduz } from './dom.js';

export function aviso(mensagem) {
    const toast = $('#toast'),
        texto = $('#toast-txt');
    if (!toast || !texto) return;

    texto.textContent = mensagem;
    toast.classList.remove('on');
    void toast.offsetWidth;
    toast.classList.add('on');

    clearTimeout(aviso.timer);
    aviso.timer = setTimeout(() => toast.classList.remove('on'), 1800);
}

export function pulsar(el) {
    if (!el || reduz) return;

    el.classList.remove('pulso');
    void el.offsetWidth;
    el.classList.add('pulso');
}
export function feedbackAdd(botao) {
    if (!botao) return;

    botao.classList.add('ok');
    const nome = botao.dataset.nomeProduto;
    botao.setAttribute('aria-label', `Adicionado: ${nome}`);
    botao.innerHTML = `${icone('cart')} Adicionado!`;

    clearTimeout(botao.feedbackTimer);

    botao.feedbackTimer = setTimeout(() => {
        botao.classList.remove('ok');
        botao.setAttribute('aria-label', `Adicionar ${nome} ao carrinho`);
        botao.innerHTML = `${icone('cart')} Adicionar`;
    }, 1100);

    aviso('Missão cumprida! Produto adicionado.');
    if (!reduz) animarProduto(botao);
}

export function animarProduto(botao) {
    const destino = $('#abrir-carrinho');
    if (!destino) return;

    const a = botao.getBoundingClientRect(),
        b = destino.getBoundingClientRect();
    const ponto = document.createElement('i');

    ponto.className = 'fly';
    document.body.appendChild(ponto);

    if (typeof ponto.animate !== 'function') {
        ponto.remove();
        return;
    }

    const x0 = a.left + a.width / 2,
        y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2,
        y1 = b.top + b.height / 2;

    const animacao = ponto.animate(
        [
            { transform: `translate(${x0}px, ${y0}px)` },
            {
                transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - 80}px) scale(1.2)`,
                offset: 0.5
            },
            { transform: `translate(${x1}px, ${y1}px) scale(.3)`, opacity: 0.4 }
        ],
        { duration: 650, easing: 'cubic-bezier(.5,0,.3,1)' }
    );

    animacao.onfinish = () => {
        ponto.remove();
        pulsar($('#badge'));
    };

    animacao.oncancel = () => ponto.remove();
}
