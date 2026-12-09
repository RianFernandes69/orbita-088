import { porBase } from '../catalogo.js';
import { emCentavos, formatarMoeda, precoValido } from '../monetario.js';
import { lojaAberta } from '../regras.js';
import { $ } from './dom.js';

const hamburguerPorVibe = { classico: 7, bacon: 5, galactico: 14 };
const refrigerantes = 300;

export function recomendarMissao(vibe, formato) {
    if (!Object.hasOwn(hamburguerPorVibe, vibe) || !['hamburguer', 'combo'].includes(formato)) return null;
    const hamburguer = porBase(hamburguerPorVibe[vibe]);
    const bebida = formato === 'combo' ? porBase(refrigerantes) : null;
    const precosBebida = bebida?.opcoes?.map((opcao) => opcao.preco).filter(precoValido) ?? [];
    if (!hamburguer?.foto || !precoValido(hamburguer.preco) || (formato === 'combo' && !precosBebida.length))
        return null;

    const total = emCentavos(hamburguer.preco) + (bebida ? emCentavos(Math.min(...precosBebida)) : 0);
    return { hamburguer, bebida, total, ids: bebida ? [hamburguer.id, bebida.id] : [hamburguer.id] };
}

export function iniciarMissao({ adicionarProdutos, abrirCarrinho }) {
    const abrir = $('#iniciar-missao');
    const dialogo = $('#missao-dialog');
    if (!abrir || !dialogo) return;

    const titulo = $('#missao-titulo');
    const progresso = $('#missao-progresso');
    const etapas = [...dialogo.querySelectorAll('[data-missao-etapa]')];
    const voltar = $('#missao-voltar');
    const adicionar = $('#missao-adicionar');
    const erro = $('#missao-erro');
    const foto = $('#missao-foto');
    let etapa = 0;
    let vibe;
    let recomendacao;

    function mostrar(indice) {
        etapa = indice;
        etapas.forEach((painel, i) => (painel.hidden = i !== indice));
        titulo.textContent = etapas[indice].dataset.titulo;
        progresso.value = indice + 1;
        voltar.hidden = indice === 0;
        erro.textContent = '';
        dialogo.scrollTop = 0;
        titulo.focus({ preventScroll: true });
    }

    function mostrarResultado(formato) {
        recomendacao = recomendarMissao(vibe, formato);
        const produto = recomendacao?.hamburguer;
        $('#missao-produto').hidden = !produto;
        adicionar.hidden = !produto;
        if (produto) {
            foto.src = produto.foto;
            foto.alt = produto.nome;
            $('#missao-nome').textContent = produto.nome;
            $('#missao-descricao').textContent = produto.desc;
            $('#missao-preco').textContent =
                (recomendacao.bebida ? 'A partir de ' : '') + formatarMoeda(recomendacao.total / 100);
            $('#missao-combo').hidden = !recomendacao.bebida;
            $('#missao-fechada').hidden = lojaAberta();
        }
        mostrar(3);
        if (!produto) erro.textContent = 'Esta recomendação está indisponível. Tente outra missão.';
    }

    abrir.disabled = false;
    abrir.addEventListener('click', () => {
        dialogo.showModal();
        mostrar(0);
    });
    $('#missao-comecar').addEventListener('click', () => mostrar(1));
    $('#missao-reiniciar').addEventListener('click', () => mostrar(1));
    voltar.addEventListener('click', () => mostrar(etapa - 1));

    dialogo.addEventListener('click', (evento) => {
        const botao = evento.target.closest('button');
        if (botao?.hasAttribute('data-missao-fechar')) dialogo.close();
        if (botao?.dataset.missaoVibe) {
            vibe = botao.dataset.missaoVibe;
            mostrar(2);
        }
        if (botao?.dataset.missaoFormato) mostrarResultado(botao.dataset.missaoFormato);
    });

    adicionar.addEventListener('click', async () => {
        if (!recomendacao) return;
        const itens = recomendacao;
        adicionar.disabled = true;
        const adicionado = await adicionarProdutos(itens.ids);
        adicionar.disabled = false;
        if (!dialogo.open || recomendacao !== itens || etapa !== 3) return;
        if (!adicionado) {
            erro.textContent = 'Não foi possível adicionar a recomendação. Confira as quantidades no carrinho.';
            return;
        }
        dialogo.close();
        abrirCarrinho(abrir);
    });
}
