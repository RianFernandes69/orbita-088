import { abrirCarrinho, abrirSite, adicionar, expect, selecionarRetirada, test } from '../navegador.js';

const chave = 'orbita088-carrinho-v841';

test('persiste adicionais e observações por unidade no IndexedDB e no espelho', async ({ page, pedidos }) => {
    await abrirSite(page);
    await adicionar(page, 2);
    await page.locator('[data-personalizar-unidades]').click();
    await page.locator('[data-alternar-adicionais]').first().click();
    await page.locator('[data-item-adicional]').first().check();
    await page.locator('[data-obs-item]').first().fill('Sem cebola');
    await expect
        .poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).itens[0][1].observacao, chave))
        .toBe('Sem cebola');
    const snapshot = await page.evaluate(
        (k) =>
            new Promise((resolve, reject) => {
                const abrir = indexedDB.open(k);
                abrir.onerror = reject;
                abrir.onsuccess = () => {
                    const r = abrir.result.transaction('estado').objectStore('estado').get(k);
                    r.onsuccess = () => resolve(JSON.parse(r.result));
                    r.onerror = reject;
                };
            }),
        chave
    );
    expect(snapshot.itens.map(([, x]) => x.adicionais.length)).toEqual([1, 0]);
    await page.reload();
    await expect(page.locator('#itens .item')).toHaveCount(1);
    await page.locator('[data-personalizar-unidades]').click();
    await expect(page.locator('[data-resumo-unidade]').first()).toContainText('Sem cebola');
    expect(pedidos).toHaveLength(0);
});

test('migra registro legado no localStorage e descarta quantidades incompatíveis', async ({ page }) => {
    await page.addInitScript((k) => {
        if (!localStorage.getItem(k)) {
            const item = { produtoId: 1, opcaoId: 1, quantidade: 2, observacao: 'Legado' };
            localStorage.setItem(
                k,
                JSON.stringify({
                    itens: [
                        [1, item],
                        [9, { ...item, quantidade: 999 }]
                    ]
                })
            );
        }
    }, chave);
    await abrirSite(page);
    await expect(page.locator('#badge')).toHaveText('2');
    await page.locator('[data-personalizar-unidades]').click();
    await expect(page.locator('[data-resumo-unidade]')).toHaveText([/Legado/, /Legado/]);
    await expect(page.locator('#estado-armazenamento')).toContainText('recuperados');
});

test('recupera espelho corrompido com a revisão válida do IndexedDB', async ({ page }) => {
    await abrirSite(page);
    await adicionar(page, 2);
    await page.waitForFunction(
        (k) =>
            new Promise((resolve) => {
                const pedido = indexedDB.open(k);
                pedido.onsuccess = () => {
                    const r = pedido.result.transaction('estado').objectStore('estado').get(k);
                    r.onsuccess = () => resolve(Boolean(r.result));
                };
            }),
        chave
    );
    await page.evaluate((k) => localStorage.setItem(k, '{incorreto'), chave);
    await page.reload();
    await expect(page.locator('#badge')).toHaveText('2');
    await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).itens.length, chave)).toBe(2);
});

test('serializa ações simultâneas e sincroniza a limpeza em três abas', async ({ page, context }) => {
    const segunda = await context.newPage(),
        terceira = await context.newPage();
    await Promise.all([page, segunda, terceira].map((p) => abrirSite(p)));
    await Promise.all([page, segunda, terceira].map((p) => p.locator('.adicionar-carrinho').first().click()));
    await Promise.all([page, segunda, terceira].map((p) => expect(p.locator('#badge')).toHaveText('3')));
    for (const p of [page, segunda, terceira]) await expect(p.locator('#itens .item')).toHaveCount(1);
    await segunda.locator('#limpar').click();
    await Promise.all([page, segunda, terceira].map((p) => expect(p.locator('#badge')).toHaveText('0')));
});

test('rejeita limpar a partir de revisão desatualizada e preserva o novo item', async ({ page, context }) => {
    const segunda = await context.newPage();
    await Promise.all([abrirSite(page), abrirSite(segunda)]);
    await adicionar(page);
    await expect(segunda.locator('#badge')).toHaveText('1');
    await page.evaluate(
        (k) =>
            new Promise((resolve) => {
                const abrir = indexedDB.open(k);
                abrir.onsuccess = () => {
                    const t = abrir.result.transaction('estado', 'readwrite');
                    const loja = t.objectStore('estado');
                    let esperar = true;
                    window.liberarTeste = () => {
                        esperar = false;
                    };
                    function manter() {
                        if (esperar) loja.get(k).onsuccess = manter;
                    }
                    loja.get(k).onsuccess = () => {
                        manter();
                        resolve();
                    };
                };
            }),
        chave
    );
    await page.locator('.adicionar-carrinho').first().click();
    await segunda.locator('#limpar').click();
    await page.evaluate(() => window.liberarTeste());
    await expect(segunda.locator('#toast-txt')).toContainText('outra aba');
    await expect(segunda.locator('#badge')).toHaveText('2');
});

test('prepara pedido e oferece cópia manual se a área de transferência falhar', async ({ page, pedidos }) => {
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'clipboard', {
            value: {
                writeText: async () => {
                    throw new Error('Área de transferência indisponível no teste');
                }
            }
        })
    );
    await abrirSite(page);
    await adicionar(page, 2);
    await abrirCarrinho(page);
    await page.locator('[data-personalizar-unidades]').click();
    await page.locator('[data-alternar-adicionais]').first().click();
    await page.locator('[data-item-adicional]').first().check();
    const observacao = 'Pão & queijo + limão 🍔 #1\nSem pimenta? 50%';
    await page.locator('[data-obs-item]').first().fill(observacao);
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    expect(pedidos).toHaveLength(0);
    await page.locator('#copiar-pedido').click();
    await expect(page.locator('#texto-pedido')).toHaveValue(/Cliente Teste/);
    await page.locator('#whatsapp-preenchido').click();
    const mensagem = await page.locator('#texto-pedido').inputValue();
    expect(mensagem).toContain(observacao.replace('\n', '\n> '));
    expect(mensagem).toContain('Quantidade: 2x');
    expect(mensagem).toMatch(/\+ .+: R\$.* por unidade/);
    expect(mensagem).toContain('TOTAL DO PEDIDO');
    expect(mensagem).toMatch(/^Código do pedido: WEB-[a-f0-9]{24}/);
    await expect.poll(() => pedidos.length).toBe(1);
    expect(pedidos[0].origin + pedidos[0].pathname).toBe('https://wa.me/5588996344919');
    const resumo = pedidos[0].searchParams.get('text');
    expect([...pedidos[0].searchParams.keys()]).toEqual(['text']);
    expect(resumo).toContain(mensagem.split('\n')[0]);
    expect(resumo).toContain('Quantidade: 2x');
    expect(resumo).toContain('TOTAL DO PEDIDO');
    expect(resumo).not.toContain('Cliente Teste');
    expect(resumo).not.toContain(observacao);
    await page.locator('#finalizar').click();
    await page.locator('#whatsapp-preenchido').click();
    await expect.poll(() => pedidos.length).toBe(2);
    expect(pedidos[1].searchParams.get('text')).toBe(resumo);
    await page.evaluate(() => {
        window.open = () => null;
    });
    await page.locator('#whatsapp-preenchido').click();
    await expect(page.locator('#estado-pedido')).toContainText('Não foi possível abrir');
    await expect(page.locator('#texto-pedido')).toHaveValue(mensagem);
    expect(pedidos).toHaveLength(2);
});

test('seleção de variante atualiza o preço e persiste após recarregar', async ({ page }) => {
    await abrirSite(page);
    const chips = page.locator('#chips [data-cat]');
    const candidato = await page.evaluate(async () => {
        const { CARDAPIO } = await import('/js/produtos.js');
        const produto = CARDAPIO.find((p) => p.agrupado && p.opcoes.length > 1);
        return { id: produto.id, categoria: produto.cat, primeira: produto.opcoes[0] };
    });
    await chips.filter({ hasText: candidato.categoria }).first().click();
    await page.locator(`.adicionar-carrinho[data-id="${candidato.id}"]`).click();
    await expect(page.locator('#badge')).toHaveText('1');
    await abrirCarrinho(page);
    await expect(page.locator('#itens .pendente')).toBeVisible();
    await page.locator('[data-grupo-carrinho]').selectOption(candidato.primeira.grupo);
    await page.locator('[data-opcao-carrinho]').selectOption(String(candidato.primeira.id));
    const preco = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
        candidato.primeira.preco
    );
    await expect(page.locator('#itens .vl')).toHaveText(preco);
    await page.reload();
    await expect(page.locator('#badge')).toHaveText('1');
    await expect(page.locator('[data-opcao-carrinho]')).toHaveValue(String(candidato.primeira.id));
});

test('preserva observações extensas na cópia e omite texto livre da URL', async ({ page, pedidos }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await abrirSite(page);
    await adicionar(page, 4);
    await abrirCarrinho(page);
    await page.locator('[data-personalizar-unidades]').click();
    const observacoes = page.locator('[data-obs-item]');
    for (let i = 0; i < 4; i++) {
        await page.locator('[data-alternar-adicionais]').nth(i).click();
        await observacoes.nth(i).fill(`Unidade ${i + 1}: ` + '🍔&'.repeat(145));
    }
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    await page.locator('#whatsapp-preenchido').click();
    await expect.poll(() => pedidos.length).toBe(1);
    const resumo = pedidos[0].searchParams.get('text');
    expect(resumo).toContain('Quantidade: 4x');
    expect(resumo).not.toContain('🍔&'.repeat(145));
    await page.locator('#copiar-pedido').click();
    const campo = page.locator('#texto-pedido');
    await expect(campo).toBeVisible();
    const mensagem = await campo.inputValue();
    expect(mensagem).toContain('Quantidade: 4x');
    expect(mensagem.match(/Observação: Unidade /g)).toHaveLength(4);
    expect(mensagem).toContain('Unidade 4: ' + '🍔&'.repeat(145));
    expect(mensagem).toContain('Obrigado por escolher a Órbita 088!');
});

test('duas ações, cópia sem navegação e resumo comercial com dois produtos', async ({ page, pedidos }) => {
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'clipboard', {
            value: {
                writeText: async (texto) => {
                    window.copiaTeste = texto;
                }
            }
        })
    );
    await abrirSite(page);
    await adicionar(page);
    await page.locator('.card:not([hidden]) .adicionar-carrinho').nth(1).click();
    await abrirCarrinho(page);
    await page.locator('[data-alternar-adicionais]').first().click();
    await page.locator('[data-item-adicional]').first().check();
    await page.locator('[data-obs-item]').first().fill('Sem cebola, molho à parte');
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    const botoes = page.locator('#pedido-preparado button');
    await expect(botoes).toHaveText(['Enviar pedido pelo WhatsApp', 'Copiar pedido']);
    const origem = page.url();
    await botoes.last().click();
    await expect(page.locator('#estado-copia')).toHaveText('Pedido copiado.');
    expect(page.url()).toBe(origem);
    expect(pedidos).toHaveLength(0);
    const copia = await page.evaluate(() => window.copiaTeste);
    await botoes.first().click();
    await expect.poll(() => pedidos.length).toBe(1);
    const resumo = pedidos[0].searchParams.get('text');
    expect(resumo).toContain('Sem cebola, molho à parte');
    expect(resumo).toContain('*2. ');
    expect(resumo.split('*ITENS DO PEDIDO*')[1]).toBe(copia.split('*ITENS DO PEDIDO*')[1]);
});

test('link extenso mantém a cópia integral sem abrir conversa vazia', async ({ page, pedidos }) => {
    await abrirSite(page);
    await adicionar(page, 16);
    await abrirCarrinho(page);
    await page.locator('[data-personalizar-unidades]').click();
    for (let i = 0; i < 16; i++) {
        await page.locator('[data-alternar-adicionais]').nth(i).click();
        await page
            .locator('[data-obs-item]')
            .nth(i)
            .fill('sem açúcar,'.repeat(24 + i) + 'sem gelo');
    }
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    await page.locator('#whatsapp-preenchido').click();
    await expect(page.locator('#estado-pedido')).toContainText('Pedido extenso');
    await expect(page.locator('#texto-pedido')).toHaveValue(/Obrigado por escolher a Órbita 088!$/);
    await expect(page.locator('#copiar-pedido')).toBeEnabled();
    expect(pedidos).toHaveLength(0);
});

test('dados de entrega não são gravados e limpar carrinho remove observações dos dois armazenamentos', async ({
    page
}) => {
    await abrirSite(page);
    await adicionar(page);
    await abrirCarrinho(page);
    await page.locator('#cliente-nome').fill('Cliente Fictício Privacidade');
    await page.locator('#cliente-cidade').selectOption('tiangua');
    await page.locator('#regiao-entrega').selectOption('centro');
    await page.locator('#cliente-rua').fill('Rua Fictícia Privacidade');
    await page.locator('#cliente-numero').fill('123');
    await page.locator('#cliente-bairro').fill('Bairro Fictício Privacidade');
    await page.locator('#cliente-referencia').fill('Referência Fictícia Privacidade');
    await page.locator('[data-obs-item]').first().fill('Observação fictícia temporária');
    const armazenamento = () =>
        page.evaluate(
            (key) =>
                new Promise((resolve, reject) => {
                    const open = indexedDB.open(key);
                    open.onerror = reject;
                    open.onsuccess = () => {
                        const db = open.result;
                        const request = db.transaction('estado').objectStore('estado').get(key);
                        request.onsuccess = () => {
                            resolve([localStorage.getItem(key), request.result]);
                            db.close();
                        };
                        request.onerror = reject;
                    };
                }),
            chave
        );
    await expect
        .poll(async () => (await armazenamento()).every((v) => v?.includes('Observação fictícia temporária')))
        .toBe(true);
    for (const raw of await armazenamento()) {
        for (const field of [
            'Cliente Fictício Privacidade',
            'Rua Fictícia Privacidade',
            'Bairro Fictício Privacidade',
            'Referência Fictícia Privacidade'
        ])
            expect(raw).not.toContain(field);
    }
    await page.locator('#limpar').click();
    await expect.poll(async () => (await armazenamento()).every((v) => JSON.parse(v).itens.length === 0)).toBe(true);
    await page.reload();
    await expect(page.locator('#cliente-nome')).toHaveValue('');
    await expect(page.locator('#badge')).toHaveText('0');
});
