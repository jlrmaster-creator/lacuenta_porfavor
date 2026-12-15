import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Category } from '@/domain/entities';
import { VoiceConsumptionsSheet } from '@/presentation/components/VoiceConsumptionsSheet';

const products = [
  {
    id: 'p1', name: 'Cerveza', categoryId: 'c1', subcategory: '', icon: '🍺', imageUrl: null,
    suggestedPriceCents: 250, active: true, ownerId: 'system', createdAt: '', updatedAt: '',
  },
  {
    id: 'p2', name: 'Café', categoryId: 'c2', subcategory: '', icon: '☕', imageUrl: null,
    suggestedPriceCents: null, active: true, ownerId: 'system', createdAt: '', updatedAt: '',
  },
];

const categories: Category[] = ['c1', 'c2'].map((id, index) => ({
  id, name: index === 0 ? 'Bebidas' : 'Cafés', kind: 'drink', icon: '🥤',
  ownerId: 'system', active: true, createdAt: '', updatedAt: '',
}));

describe('VoiceConsumptionsSheet', () => {
  it('analiza una frase y guarda varias consumiciones', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <VoiceConsumptionsSheet
        products={products}
        categories={categories}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );

    await user.type(
      screen.getByRole('textbox'),
      'dos cervezas, 3 euros, dos cafes, 1,5 euros',
    );
    await user.click(screen.getByRole('button', { name: /analizar frase/i }));

    expect(screen.getByText('Consumición 1')).toBeInTheDocument();
    expect(screen.getByText('Consumición 2')).toBeInTheDocument();
    expect(screen.getByText(/9,00/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /guardar 2 consumiciones/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith([
      expect.objectContaining({ productId: 'p1', quantity: 2, unitPriceCents: 300 }),
      expect.objectContaining({ productId: 'p2', quantity: 2, unitPriceCents: 150 }),
    ]);
  });
});
