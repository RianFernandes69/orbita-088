/* IMPORTAÇÕES */

import { $, $$, comportamentoRolagem, definirTexto, mediaCarrinho, mediaFinalizacao, reduz } from './dom.js';
import { INTERFACE } from '../config.js';
import { aviso, pulsar } from './feedback.js';
import { formatarMoeda } from '../monetario.js';
import { lojaAberta } from '../regras.js';
import { resumoCarrinho } from '../carrinho.js';

export function criarNavegacao({ carrinho, atualizarFuncionamento }) {
    const topo = $('#topo');
    const hero = $('#inicio');
    const botaoVoltarTopo = $('#voltar-topo');
    let ticking = false;

    /* 29. ALINHAMENTO AUTOMÁTICO */

    /* LAYOUT E FINALIZAÇÃO MOBILE */

    function alinharCarrinho() {
        if (mediaCarrinho.matches) return;

        const cardapio = $('#cardapio'),
            grid = $('#grid');
        if (!cardapio || !grid) return;

        const distancia = Math.max(
            0,
            Math.round(grid.getBoundingClientRect().top - cardapio.getBoundingClientRect().top)
        );

        document.documentElement.style.setProperty('--alinhamento-carrinho', `${distancia}px`);
    }

    function iniciarAlinhamento() {
        alinharCarrinho();

        window.addEventListener('resize', alinharCarrinho, { passive: true });
        document.fonts?.ready?.then(alinharCarrinho);

        if (typeof ResizeObserver !== 'undefined') {
            const observador = new ResizeObserver(alinharCarrinho);

            [$('.sec-h'), $('.categorias-fixas')].filter(Boolean).forEach((el) => observador.observe(el));
        }
    }

    /* 30. CARRINHO MOBILE */

    function atualizarFinalizacaoMobile() {
        const barra = $('#finalizacao-mobile');
        if (!barra) return;

        const { qtd, subtotalCentavos, pendente } = resumoCarrinho(carrinho);
        const visivel = mediaFinalizacao.matches && !!qtd && !document.body.classList.contains('carrinho-aberto');
        const subtotal = `${pendente ? 'Parcial: ' : ''}${formatarMoeda(subtotalCentavos / 100)}`;
        const valorMudou = $('#finalizacao-subtotal').textContent !== subtotal;

        definirTexto('#finalizacao-quantidade', `${qtd} ${qtd === 1 ? 'produto' : 'produtos'}`);
        definirTexto('#finalizacao-subtotal', subtotal);
        barra.inert = !visivel;
        barra.classList.toggle('visivel', visivel);
        document.body.classList.toggle('com-finalizacao-mobile', visivel);
        if (visivel && valorMudou) pulsar($('#finalizacao-subtotal'));
    }

    function iniciarFinalizacaoMobile() {
        const barra = $('#finalizacao-mobile');
        if (!barra) return;

        new ResizeObserver(() => {
            document.body.style.setProperty('--altura-finalizacao', `${barra.offsetHeight}px`);
        }).observe(barra);

        mediaFinalizacao.addEventListener('change', atualizarFinalizacaoMobile);

        $('#finalizar-mobile')?.addEventListener('click', () => {
            if (!lojaAberta()) {
                atualizarFuncionamento();
                aviso('Loja fechada. Pedidos das 18h às 02h.');
                return;
            }
            if (!carrinho.size) return;

            gaveta(true, $('#finalizar-mobile'));
            const primeiraPendencia = $('#itens .vl.pendente')
                ?.closest('.item')
                ?.querySelector('select:not(:disabled)');
            const destino = primeiraPendencia || $('#titulo-dados-pedido');
            destino?.focus({ preventScroll: true });
            destino?.scrollIntoView({ block: 'start', behavior: comportamentoRolagem() });
        });
    }

    let retornoFocoCarrinho;

    /* GAVETA DO CARRINHO */

    const fundoDaGaveta = new Set();

    function alternarFundoDaGaveta(gaveta, overlay, aberto) {
        if (!aberto) {
            for (const elemento of fundoDaGaveta) elemento.inert = false;
            fundoDaGaveta.clear();
            return;
        }

        for (let nivel = gaveta; nivel.parentElement && nivel !== document.body; nivel = nivel.parentElement) {
            for (const irmao of nivel.parentElement.children) {
                if (irmao === nivel || irmao === overlay || irmao.id === 'toast' || irmao.inert) continue;
                irmao.inert = true;
                fundoDaGaveta.add(irmao);
            }
        }
    }

    function gaveta(abrir, origem = $('#abrir-carrinho')) {
        const el = $('#carrinho'),
            overlay = $('#overlay');
        if (!el || !overlay) return;

        const aberto = abrir && mediaCarrinho.matches;
        const estavaAberto = el.classList.contains('aberto');

        el.classList.toggle('aberto', aberto);
        el.inert = mediaCarrinho.matches && !aberto;
        if (aberto) {
            el.setAttribute('role', 'dialog');
            el.setAttribute('aria-modal', 'true');
            el.setAttribute('aria-labelledby', 'titulo-carrinho');
        } else {
            el.removeAttribute('role');
            el.removeAttribute('aria-modal');
            el.removeAttribute('aria-labelledby');
        }
        overlay.hidden = !aberto;
        if (aberto !== estavaAberto) alternarFundoDaGaveta(el, overlay, aberto);

        document.body.classList.toggle('carrinho-aberto', aberto);
        $('#abrir-carrinho')?.setAttribute('aria-expanded', String(aberto));

        atualizarFinalizacaoMobile();

        if (aberto) {
            if (!estavaAberto) {
                retornoFocoCarrinho = origem;
                el.scrollTop = 0;
            }
            menu(false);
            $('#fechar-carrinho')?.focus({ preventScroll: true });
        } else if (estavaAberto) {
            const retorno =
                retornoFocoCarrinho?.getClientRects().length && !retornoFocoCarrinho.closest('[inert]')
                    ? retornoFocoCarrinho
                    : $('#abrir-carrinho');
            retorno?.focus({ preventScroll: true });
        }

        atualizarBotaoTopo();
    }

    function abrirCarrinho(origem) {
        if (mediaCarrinho.matches) gaveta(true, origem);
        else {
            const titulo = $('#titulo-carrinho');
            if (origem && titulo) {
                titulo.tabIndex = -1;
                titulo.focus({ preventScroll: true });
            }
            $('#carrinho')?.scrollIntoView({ behavior: comportamentoRolagem(), block: 'center' });
        }
    }

    function iniciarGaveta() {
        $('#abrir-carrinho')?.addEventListener('click', () => abrirCarrinho());

        $('#fechar-carrinho')?.addEventListener('click', () => gaveta(false));
        $('#overlay')?.addEventListener('click', () => gaveta(false));

        const gavetaCarrinho = $('#carrinho');
        gavetaCarrinho?.addEventListener('keydown', (e) => {
            if (e.key !== 'Tab' || !gavetaCarrinho.classList.contains('aberto')) return;

            const controles = [
                ...gavetaCarrinho.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')
            ].filter(
                (el) =>
                    el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length
            );
            const primeiro = controles[0];
            const ultimo = controles.at(-1);

            if (
                !primeiro ||
                e.target === gavetaCarrinho ||
                (e.shiftKey ? e.target === primeiro : e.target === ultimo)
            ) {
                e.preventDefault();
                (e.shiftKey ? ultimo || gavetaCarrinho : primeiro || gavetaCarrinho).focus();
            }
        });

        const verificarTela = (e) => {
            gaveta(false);
            if (!e.matches) alinharCarrinho();
        };
        verificarTela(mediaCarrinho);

        if (mediaCarrinho.addEventListener) mediaCarrinho.addEventListener('change', verificarTela);
        else mediaCarrinho.addListener(verificarTela);
    }

    /* 31. MENU MOBILE */

    /* MENU E CABEÇALHO */

    function menu(abrir) {
        $('#nav')?.classList.toggle('aberto', abrir);
        $('#menu-btn')?.setAttribute('aria-expanded', String(abrir));
    }

    function iniciarMenu() {
        $('#menu-btn')?.addEventListener('click', () => menu(!$('#nav')?.classList.contains('aberto')));

        $$('#nav a').forEach((link) =>
            link.addEventListener('click', (e) => {
                if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                destinoMenu = link.hash;
                posicaoAposMenu = undefined;
                menu(false);
                atualizarNavegacao();
            })
        );

        // A âncora nativa pode alcançar o fim da página tanto para Sobre como para Contato.
        window.addEventListener('wheel', liberarDestinoMenu, { passive: true });
        window.addEventListener('touchmove', liberarDestinoMenu, { passive: true });
        document.addEventListener('scrollend', () => {
            if (destinoMenu && posicaoAposMenu === undefined) posicaoAposMenu = window.scrollY;
        });
        window.addEventListener('hashchange', () => {
            if (destinoMenu !== location.hash) liberarDestinoMenu();
        });
        document.addEventListener('keydown', (e) => {
            const teclasDeRolagem = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !teclasDeRolagem.includes(e.key)) return;
            if (e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable]')) return;
            if (e.key === ' ' && e.target instanceof Element && e.target.closest('button, summary, [role="button"]'))
                return;
            liberarDestinoMenu();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            if ($('#carrinho')?.classList.contains('aberto')) gaveta(false);
            else if ($('#nav')?.classList.contains('aberto')) {
                menu(false);
                $('#menu-btn')?.focus();
            }
        });
    }

    /* 32. VOLTAR AO TOPO */

    function atualizarBotaoTopo() {
        if (!botaoVoltarTopo) return;

        const aberto = mediaCarrinho.matches && $('#carrinho')?.classList.contains('aberto');
        botaoVoltarTopo.hidden = window.scrollY <= 400 || aberto;
    }

    function iniciarBotaoTopo() {
        botaoVoltarTopo?.addEventListener('click', () => {
            liberarDestinoMenu();
            window.scrollTo({ top: 0, behavior: comportamentoRolagem() });
        });

        atualizarBotaoTopo();
    }

    /* 33. CABEÇALHO DINÂMICO */

    function atualizarAlturaCabecalho() {
        if (!topo) return;

        const altura = Math.round(topo.getBoundingClientRect().height);

        document.documentElement.style.setProperty('--altura-cabecalho-total', `${altura}px`);
        alinharCarrinho();
    }

    function iniciarAlturaCabecalho() {
        atualizarAlturaCabecalho();
        window.addEventListener('resize', atualizarAlturaCabecalho, { passive: true });

        if (topo && typeof ResizeObserver !== 'undefined') new ResizeObserver(atualizarAlturaCabecalho).observe(topo);
    }

    /* 34. ANIMAÇÕES DE ENTRADA */

    /* ANIMAÇÕES E ROLAGEM */

    function iniciarAnimacoes() {
        const elementos = $$('.reveal');

        if (reduz || typeof IntersectionObserver === 'undefined') {
            elementos.forEach((el) => el.classList.add('vis'));
            return;
        }

        const observador = new IntersectionObserver(
            (registros) => {
                registros.forEach((r) => {
                    if (!r.isIntersecting) return;
                    r.target.classList.add('vis');
                    observador.unobserve(r.target);
                });
            },
            { threshold: 0.08 }
        );

        elementos.forEach((el) => {
            if (!el.classList.contains('vis')) observador.observe(el);
        });
    }

    /* 35. NAVEGAÇÃO E SCROLL */

    let secoesNavegacao;
    let secaoAtiva;
    let destinoMenu;
    let posicaoAposMenu;

    function liberarDestinoMenu() {
        if (!destinoMenu) return;
        destinoMenu = undefined;
        posicaoAposMenu = undefined;
        onScroll();
    }

    function secaoNaRolagem() {
        const pagina = document.scrollingElement;
        if (pagina.scrollTop <= 0) return 'inicio';
        if (Math.ceil(pagina.scrollTop + pagina.clientHeight) >= pagina.scrollHeight) {
            return 'contato';
        }

        let atual = 'inicio';
        const alturaCabecalho = topo?.getBoundingClientRect().bottom ?? INTERFACE.alturaCabecalho;
        const limite = alturaCabecalho + (window.innerHeight - alturaCabecalho) / 2;
        for (const [, secao] of secoesNavegacao) {
            if (secao?.id === 'avaliacoes' && (!mediaFinalizacao.matches || secao.hidden)) continue;
            const entrada = secao?.id === 'contato' ? alturaCabecalho + 4 : limite;
            if (secao && secao.getBoundingClientRect().top <= entrada) atual = secao.id;
        }
        return atual;
    }

    function atualizarNavegacao() {
        secoesNavegacao ??= $$('#nav a').map((link) => [link, document.getElementById(link.hash.slice(1))]);
        const atual = destinoMenu ? destinoMenu.slice(1) : secaoNaRolagem();
        if (secaoAtiva === atual) return;

        secaoAtiva = atual;
        for (const [link] of secoesNavegacao) {
            const selecionado = link.hash === `#${atual}`;
            link.classList.toggle('ativo', selecionado);
            if (selecionado) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        }
    }

    function onScroll() {
        if (ticking) return;
        ticking = true;

        requestAnimationFrame(() => {
            const posicao = window.scrollY;
            topo?.classList.toggle('rolou', posicao > 20);

            if (hero && !reduz) hero.style.setProperty('--sy', String(Math.min(posicao, window.innerHeight)));

            if (posicaoAposMenu !== undefined && Math.abs(posicao - posicaoAposMenu) > 1) liberarDestinoMenu();
            atualizarBotaoTopo();
            atualizarNavegacao();
            ticking = false;
        });
    }

    /* 36. PARALLAX */

    function iniciarParallax() {
        if (!hero || reduz || !matchMedia('(hover: hover)').matches) return;

        hero.addEventListener('pointermove', (e) => {
            if (e.pointerType !== 'mouse') return;
            hero.style.setProperty('--px', (e.clientX / window.innerWidth - 0.5).toFixed(3));
        });

        hero.addEventListener('pointerleave', () => hero.style.setProperty('--px', '0'));
    }

    /* 37. JANELA DE DETALHES */

    /* DETALHES DO CARDÁPIO */

    function iniciarDetalhes() {
        const dialog = $('#detalhes-dialog');
        if (!dialog) return;

        $('#fechar-detalhes')?.addEventListener('click', () => dialog.close());

        dialog.addEventListener('click', (e) => {
            if (e.target !== dialog) return;

            const a = dialog.getBoundingClientRect();

            if (e.clientX < a.left || e.clientX > a.right || e.clientY < a.top || e.clientY > a.bottom) dialog.close();
        });
    }

    return {
        atualizarFinalizacaoMobile,
        abrirCarrinho,
        iniciarGaveta,
        iniciarFinalizacaoMobile,
        iniciarMenu,
        iniciarBotaoTopo,
        iniciarDetalhes,
        iniciarAnimacoes,
        iniciarAlturaCabecalho,
        atualizarAlturaCabecalho,
        iniciarAlinhamento,
        iniciarParallax,
        onScroll
    };
}
