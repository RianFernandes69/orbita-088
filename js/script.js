/* IMPORTAÇÕES */

import { $, definirOculto, definirTexto } from './interface/dom.js';
import { VERSAO } from './config.js?v=8.12.14';
import {
    aplicarFiltro,
    iniciarBusca,
    iniciarCategorias,
    renderizarCardapio,
    renderizarCategorias
} from './interface/catalogo.js';
import { aviso } from './interface/feedback.js';
import { catalogo } from './catalogo.js';
import { criarCarrinhoUI } from './interface/carrinho.js?v=8.12.12';
import { criarCheckoutUI } from './interface/checkout.js?v=8.12.14-endereco.1';
import { criarEstadoCarrinho } from './carrinho.js';
import { iniciarOrbita } from './interface/orbita.js?v=8.12.14';
import { iniciarMissao } from './interface/missao.js?v=8.12.14';
import { iniciarOrbi } from './interface/orbi.js';
import { criarNavegacao } from './interface/navegacao.js?v=8.12.14-qa.2';
import { criarPersistencia } from './dados/persistencia.js?v=8.12.9';
import { registrarFalha } from './diagnostico.js';

/* COORDENAÇÃO DOS MÓDULOS */

function iniciarSistema() {
    if (!catalogo.length) {
        registrarFalha('catalogo-indisponivel');
        definirOculto('#erro-cardapio', false);
    }

    const estado = criarEstadoCarrinho();
    const navegacao = criarNavegacao({
        carrinho: estado.itens,
        atualizarFuncionamento: () => checkout.atualizarFuncionamento()
    });
    const persistencia = criarPersistencia({
        estado,
        aoAlterar: () => interfaceCarrinho.atualizarCarrinho(),
        avisarArmazenamento(mensagem) {
            definirTexto('#estado-armazenamento', mensagem);
            definirOculto('#estado-armazenamento', false);
        },
        aviso
    });
    const checkout = criarCheckoutUI({
        carrinho: estado.itens,
        persistencia,
        atualizarFinalizacaoMobile: navegacao.atualizarFinalizacaoMobile
    });
    const interfaceCarrinho = criarCarrinhoUI({
        estado,
        alterarCarrinho: persistencia.alterarCarrinho,
        atualizarResumoPedido: checkout.atualizarResumoPedido,
        atualizarFuncionamento: checkout.atualizarFuncionamento,
        limparDadosPedido: checkout.limparDadosPedido,
        limparPedidoPreparado: checkout.limparPedidoPreparado,
        revalidarPedidoPreparado: checkout.revalidarPedidoPreparado
    });

    persistencia.iniciar();
    renderizarCardapio();
    renderizarCategorias();
    aplicarFiltro();

    interfaceCarrinho.iniciarEventosCarrinho();
    checkout.iniciarWhatsApp();
    iniciarCategorias();
    iniciarBusca(navegacao.atualizarAlturaCabecalho);
    navegacao.iniciarGaveta();
    navegacao.iniciarFinalizacaoMobile();
    navegacao.iniciarMenu();
    navegacao.iniciarBotaoTopo();
    navegacao.iniciarDetalhes();
    if (catalogo.length) {
        iniciarMissao({
            adicionarProdutos: interfaceCarrinho.adicionarProdutos,
            adicionarPublicado: interfaceCarrinho.adicionarPublicado,
            abrirCarrinho: navegacao.abrirCarrinho
        });
    }
    checkout.iniciarDadosPedido();
    checkout.iniciarPagamento();
    interfaceCarrinho.atualizarCarrinho();

    document.documentElement.classList.add('js');
    iniciarOrbita($('.orbit-fx'));
    iniciarOrbi($('#sobre'));
    navegacao.iniciarAnimacoes();
    navegacao.iniciarAlturaCabecalho();
    navegacao.iniciarAlinhamento();
    navegacao.iniciarParallax();
    checkout.iniciarFuncionamento();
    window.addEventListener('scroll', navegacao.onScroll, { passive: true });
    window.addEventListener('resize', navegacao.onScroll, { passive: true });
    navegacao.onScroll();
    console.info(`Órbita 088 V${VERSAO} — Sistema inicializado.`);
}

/* INICIALIZAÇÃO */

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarSistema, { once: true });
else iniciarSistema();
