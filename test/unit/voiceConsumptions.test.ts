import { describe, expect, it } from 'vitest';
import { matchVoiceProduct, parseVoiceConsumptions } from '@/domain/services/voiceConsumptions';

const catalog = [
  { id: 'p1', name: 'Cerveza', categoryId: 'c1', suggestedPriceCents: 250 },
  { id: 'p2', name: 'Botella de agua', categoryId: 'c1', suggestedPriceCents: 150 },
  { id: 'p3', name: 'Café', categoryId: 'c2', suggestedPriceCents: null },
];

describe('parser de consumiciones dictadas', () => {
  it('parsea el ejemplo: varias consumiciones separadas por comas', () => {
    const items = parseVoiceConsumptions(
      'dos cervezas, 3 euros, una botella de agua, 1,5 euros, dos cafes, 3 euros',
      catalog,
    );

    expect(items).toHaveLength(3);
    expect(items.map((item) => [item.quantity, item.productName, item.unitPriceCents])).toEqual([
      [2, 'Cerveza', 300],
      [1, 'Botella de agua', 150],
      [2, 'Café', 300],
    ]);
    expect(items.every((item) => item.warning === undefined)).toBe(true);
  });

  it('parsea precios en palabras y varias consumiciones sin comas', () => {
    const items = parseVoiceConsumptions(
      'dos cervezas tres euros una botella de agua uno coma cinco euros dos cafes tres euros',
      catalog,
    );

    expect(items).toHaveLength(3);
    expect(items.map((item) => [item.quantity, item.productName, item.unitPriceCents])).toEqual([
      [2, 'Cerveza', 300],
      [1, 'Botella de agua', 150],
      [2, 'Café', 300],
    ]);
  });

  it('no pierde el precio cuando el navegador transcribe los dígitos como palabras', () => {
    const items = parseVoiceConsumptions('dos cervezas tres euros', catalog);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ productId: 'p1', quantity: 2, unitPriceCents: 300 });
    expect(items[0]?.warning).toBeUndefined();
  });

  it('interpreta «uno coma cinco» como 1,50 € y «un euro con cinco» como 1,05 €', () => {
    expect(parseVoiceConsumptions('un cafe uno coma cinco', catalog)[0]?.unitPriceCents).toBe(150);
    expect(parseVoiceConsumptions('un cafe un euro con cinco', catalog)[0]?.unitPriceCents).toBe(105);
  });

  it('acepta la forma «producto a precio» en el mismo trozo', () => {
    const items = parseVoiceConsumptions('dos cervezas a 3 euros, una botella de agua por 1,5 euros', catalog);

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ quantity: 2, productId: 'p1', unitPriceCents: 300 });
    expect(items[1]).toMatchObject({ quantity: 1, productId: 'p2', unitPriceCents: 150 });
  });

  it('entiende números en palabras y el precio con «con»', () => {
    const items = parseVoiceConsumptions('dos cafés, un euro con cincuenta', catalog);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ quantity: 2, productId: 'p3', unitPriceCents: 150 });
  });

  it('usa el precio orientativo cuando no se dicta importe', () => {
    const items = parseVoiceConsumptions('una cerveza', catalog);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ quantity: 1, productId: 'p1', unitPriceCents: 250 });
  });

  it('consumición sin precio ni orientativo queda marcada para revisar', () => {
    const items = parseVoiceConsumptions('un cafe', catalog);

    expect(items).toHaveLength(1);
    expect(items[0]?.unitPriceCents).toBe(0);
    expect(items[0]?.warning).toContain('Sin precio');
  });

  it('acepta dígitos y coma decimal', () => {
    const items = parseVoiceConsumptions('2 cervezas, 2,50 euros', catalog);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ quantity: 2, unitPriceCents: 250 });
  });

  it('guarda como texto libre lo que no está en el catálogo', () => {
    const items = parseVoiceConsumptions('un donut, 2 euros', catalog);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ productId: '', productName: 'donut', quantity: 1, unitPriceCents: 200 });
    expect(items[0]?.warning).toContain('texto libre');
  });

  it('devuelve una lista vacía para una frase vacía', () => {
    expect(parseVoiceConsumptions('   ', catalog)).toEqual([]);
  });
});

describe('correspondencia con el catálogo', () => {
  it('ignora mayúsculas, acentos y plurales', () => {
    expect(matchVoiceProduct('CAFÉS', catalog)?.id).toBe('p3');
    expect(matchVoiceProduct('botellas de agua', catalog)?.id).toBe('p2');
    expect(matchVoiceProduct('cerveza', catalog)?.id).toBe('p1');
  });

  it('no inventa coincidencias', () => {
    expect(matchVoiceProduct('patatas fritas', catalog)).toBeNull();
  });
});
