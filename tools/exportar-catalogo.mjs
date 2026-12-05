import { ADICIONAIS_POR_CATEGORIA, CARDAPIO, IMAGENS_OTIMIZADAS } from '../js/produtos.js';

// EXPORTAÇÃO DO CATÁLOGO EXISTENTE

const cents = (price) => Math.round(price * 100);
const categories = [...new Set(CARDAPIO.map((product) => product.cat))];
const groups = (items) =>
    items?.length
        ? [
              {
                  name: 'Adicionais',
                  kind: 'addon',
                  minimum: 0,
                  maximum: items.length,
                  options: items.map(({ nome, preco }) => ({ name: nome, surcharge_cents: cents(preco) }))
              }
          ]
        : [];

const data = {
    categories: categories.map((name, position) => ({
        name,
        position,
        groups: groups(ADICIONAIS_POR_CATEGORIA[name])
    })),
    products: CARDAPIO.map((product, position) => {
        const options = product.opcoes || [];
        const price = options.length ? Math.min(...options.map(({ preco }) => cents(preco))) : cents(product.preco);
        const image = IMAGENS_OTIMIZADAS[product.img]?.[0]?.[0] || product.img;
        return {
            source: product.id,
            category: product.cat,
            name: product.nome,
            description: product.desc ?? '',
            price_cents: price,
            image: image.replace(/^images\//, ''),
            position,
            groups: options.length
                ? [
                      {
                          name: product.rotulo,
                          kind: 'variation',
                          minimum: 1,
                          maximum: 1,
                          options: options.map((option) => ({
                              name: [option.grupo, option.opcao].filter(Boolean).join(' · '),
                              surcharge_cents: cents(option.preco) - price
                          }))
                      }
                  ]
                : []
        };
    })
};
process.stdout.write(JSON.stringify(data, null, 2));
