import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Product } from '@/domain/entities';
import { ConsumptionFormSheet } from '@/presentation/components/ConsumptionFormSheet';

const categories: Category[] = [
  { id: 'c1', name: 'Bebidas', kind: 'drink', icon: '🥤', ownerId: 'system', active: true, createdAt: '', updatedAt: '' },
  { id: 'c2', name: 'Cafés', kind: 'drink', icon: '☕', ownerId: 'system', active: true, createdAt: '', updatedAt: '' },
];

const products: Product[] = [
  {
    id: 'p1', name: 'Cerveza', categoryId: 'c1', subcategory: '', icon: '🍺', imageUrl: null,
    suggestedPriceCents: 250, active: true, ownerId: 'system', createdAt: '', updatedAt: '',
  },
  {
    id: 'p2', name: 'Café', categoryId: 'c2', subcategory: '', icon: '☕', imageUrl: null,
    suggestedPriceCents: null, active: true, ownerId: 'system', createdAt: '', updatedAt: '',
  },
];

describe('ConsumptionFormSheet en modo edición', () => {
  it('muestra el producto y permite cambiarlo', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <ConsumptionFormSheet
        products={products}
        categories={categories}
        initial={{ productId: 'p1', productName: 'Cerveza', categoryId: 'c1', quantity: 2, unitPriceCents: 300, note: 'sin hielo' }}
        title="Editar consumición"
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByPlaceholderText(/caña/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cerveza/i })).toBeInTheDocument();

    const cafeTile = screen.getByText('Café').closest('button') as HTMLButtonElement;
    await user.click(cafeTile);
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith({
      productId: 'p2',
      productName: 'Café',
      categoryId: 'c2',
      quantity: 2,
      unitPriceCents: 300,
      note: 'sin hielo',
    });
  });

  it('permite editar y guardar un producto de texto libre', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <ConsumptionFormSheet
        products={products}
        categories={categories}
        initial={{ productId: '', productName: 'Donut', categoryId: '', quantity: 1, unitPriceCents: 200, note: '' }}
        title="Editar consumición"
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );

    const nameInput = screen.getByPlaceholderText('Nombre del producto');
    expect(nameInput).toHaveValue('Donut');
    await user.clear(nameInput);
    await user.type(nameInput, 'Donut glaseado');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      productId: '',
      productName: 'Donut glaseado',
      unitPriceCents: 200,
    }));
  });
});
