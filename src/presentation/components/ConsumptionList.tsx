import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Consumption, Product } from '@/domain/entities';
import { formatCents } from '@/core/money';
import { EmptyState } from './ui';

interface Props {
  consumptions: Consumption[];
  products: Product[];
  memberNames?: Record<string, string>;
  editable?: (consumption: Consumption) => boolean;
  canDuplicate?: (consumption: Consumption) => boolean;
  onEdit?: (consumption: Consumption) => void;
  onDelete?: (consumption: Consumption) => void;
  onDuplicate?: (consumption: Consumption) => void;
}

export function ConsumptionList({ consumptions, products, memberNames, editable, canDuplicate, onEdit, onDelete, onDuplicate }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);

  if (consumptions.length === 0) {
    return <EmptyState icon="🍽️" title="Sin consumiciones" text="Añade la primera bebida o comida para empezar." />;
  }
  const iconFor = (c: Consumption) => products.find((p) => p.id === c.productId)?.icon ?? '🍴';
  return (
    <div>
      {consumptions.map((c) => {
        const canEdit = editable?.(c) ?? false;
        const dup = (canDuplicate?.(c) ?? canEdit) && !!onDuplicate;
        const opened = openId === c.id;
        const hasSwipe = canEdit && (dup || !!onDelete);
        return (
          <div
            className={`consumption-swipe ${opened ? 'open' : ''}`}
            key={c.id}
            onTouchStart={(e) => { const t = e.touches[0]; if (!t) return; startX.current = t.clientX; startY.current = t.clientY; }}
            onTouchEnd={(e) => {
              if (startX.current === null || startY.current === null) return;
              const t = e.changedTouches[0];
              if (!t) return;
              const dx = t.clientX - startX.current;
              const dy = t.clientY - startY.current;
              startX.current = null; startY.current = null;
              if (Math.abs(dy) > Math.abs(dx) || Math.abs(dx) < 35) return;
              if (dx < 0 && hasSwipe) setOpenId(c.id);
              if (dx > 0) setOpenId(null);
            }}
          >
            {hasSwipe ? (
              <div className="swipe-actions" aria-hidden={!opened}>
                {dup && onDuplicate ? (
                  <button className="swipe-action" onClick={() => { onDuplicate(c); setOpenId(null); }} aria-label="Duplicar" title="Duplicar">
                    <Copy size={16} />
                    <span>Duplicar</span>
                  </button>
                ) : null}
                {canEdit && onDelete ? (
                  <button className="swipe-action danger" onClick={() => { onDelete(c); setOpenId(null); }} aria-label="Eliminar" title="Eliminar">
                    <Trash2 size={16} />
                    <span>Borrar</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="consumption-item swipe-content" onClick={() => { if (opened) setOpenId(null); }}>
              <span className="emoji">{iconFor(c)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{c.productName}</strong>
                <small>
                  {c.quantity} × {formatCents(c.unitPriceCents)}
                  {memberNames?.[c.userId] ? ` · ${memberNames[c.userId]}` : ''}
                  {c.note ? ` · ${c.note}` : ''}
                </small>
              </div>
              <strong>{formatCents(c.subtotalCents)}</strong>
              {(canEdit || dup) ? (
                <div className="row" style={{ gap: 2 }}>
                  {dup && onDuplicate ? (
                    <button className="icon-button" onClick={(e) => { e.stopPropagation(); onDuplicate(c); }} aria-label="Duplicar" title="Duplicar"><Copy size={16} /></button>
                  ) : null}
                  {canEdit && onEdit ? (
                    <button className="icon-button" onClick={(e) => { e.stopPropagation(); onEdit(c); }} aria-label="Editar"><Pencil size={16} /></button>
                  ) : null}
                  {canEdit && onDelete ? (
                    <button className="icon-button" onClick={(e) => { e.stopPropagation(); onDelete(c); }} aria-label="Eliminar"><Trash2 size={16} color="var(--danger)" /></button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Botones rápidos con los productos más recientes/favoritos para añadir una unidad de un toque. */
export function QuickAddRow({
  products,
  consumptions,
  favoriteProducts,
  onAdd,
}: {
  products: Product[];
  consumptions: Consumption[];
  favoriteProducts?: Array<Product & { lastPriceCents: number }>;
  onAdd: (product: Product & { lastPriceCents?: number }) => void;
}) {
  const recentIds = [...new Set(consumptions.map((c) => c.productId))];
  const favIds = (favoriteProducts ?? []).map((p) => p.id);
  const orderedIds = [...new Set([...favIds, ...recentIds])].slice(0, 8);
  const byId = new Map(products.map((p) => [p.id, p]));
  const picked: Array<Product & { lastPriceCents?: number }> = orderedIds
    .map((id) => {
      const fav = favoriteProducts?.find((p) => p.id === id);
      const base = fav ?? byId.get(id);
      if (!base) return undefined;
      return fav ? fav : base;
    })
    .filter((p): p is Product & { lastPriceCents?: number } => p !== undefined);
  const fallback = products.filter((p) => !orderedIds.includes(p.id)).slice(0, Math.max(0, 6 - picked.length));
  const all = [...picked, ...fallback].slice(0, 8);
  if (all.length === 0) return null;
  return (
    <div className="chip-row" aria-label="Añadir rápido">
      {all.map((p) => (
        <button key={p.id} className="chip" onClick={() => onAdd(p)} title={`Añadir ${p.name}`}>
          {p.icon} {p.name} <strong>+</strong>
        </button>
      ))}
    </div>
  );
}
