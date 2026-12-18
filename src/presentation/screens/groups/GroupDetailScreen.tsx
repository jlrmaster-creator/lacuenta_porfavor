import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LockKeyhole, Mic, QrCode, ReceiptText, Share2, Trash2 } from 'lucide-react';
import type { Consumption } from '@/domain/entities';
import type { NewConsumptionInput } from '@/domain/ports';
import { formatDateTime } from '@/core/date';
import { buildInviteUrl } from '@/core/invite';
import { formatCents } from '@/core/money';
import { shareText } from '@/core/share';
import { getVenueFavoriteProducts, rememberVenueProduct, venueKeyFromName } from '@/core/venueFavorites';
import { notifyLocal } from '@/core/notifications';
import QRCode from 'react-qr-code';
import { canDeleteGroup, roleLabel } from '@/domain/services/permissions';
import { totalsPerUser } from '@/domain/services/totals';
import { ConsumptionFormSheet } from '@/presentation/components/ConsumptionFormSheet';
import { VoiceConsumptionsSheet } from '@/presentation/components/VoiceConsumptionsSheet';
import { ConsumptionList, QuickAddRow } from '@/presentation/components/ConsumptionList';
import { Banner, Button, Card, Spinner, TotalDisplay } from '@/presentation/components/ui';
import { useAction, useAuth, useCatalog, useGroup } from '@/state/hooks';
import { groupsRepository } from '@/state/repositories';

export function GroupDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { group, members, consumptions, activity, error } = useGroup(id);
  const { products, categories } = useCatalog();
  const { run, pending } = useAction();
  const [sheet, setSheet] = useState<Consumption | 'new' | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const seenConsumptionIds = useRef<Set<string> | null>(null);
  const prevGroupStatus = useRef<string | null>(null);
  const memberNames = Object.fromEntries(members.map((m) => [m.uid, m.displayName]));

  useEffect(() => {
    if (!group || !user) return;
    if (prevGroupStatus.current && prevGroupStatus.current !== group.status && group.status === 'closed') {
      notifyLocal('Cuenta cerrada', `La cuenta del grupo "${group.name}" se ha cerrado.`, `group-closed-${group.id}`);
    }
    prevGroupStatus.current = group.status;
  }, [group, user]);

  useEffect(() => {
    if (!group || !user) return;
    const ids = new Set(consumptions.map((c) => c.id));
    if (seenConsumptionIds.current === null) {
      seenConsumptionIds.current = ids;
      return;
    }
    for (const c of consumptions) {
      if (!seenConsumptionIds.current.has(c.id) && c.userId !== user.uid) {
        notifyLocal('Nueva consumición', `${memberNames[c.userId] ?? 'Alguien'} añadió ${c.quantity} × ${c.productName} en "${group.name}".`, `cons-${c.id}`);
      }
    }
    seenConsumptionIds.current = ids;
  }, [consumptions, group, user, memberNames]);

  if (error) return <Banner>{error}</Banner>;
  if (!group) return <Spinner />;

  const membership = members.find((m) => m.uid === user?.uid) ?? null;
  const isAdmin = membership?.role === 'admin';
  const active = group.status === 'active';
  const totals = totalsPerUser(consumptions, members);
  const maxTotal = Math.max(...totals.map((t) => t.totalCents), 1);

  const venueKey = venueKeyFromName(`grupo:${group.name}`);
  const venueFavorites = getVenueFavoriteProducts(venueKey, products);

  const submit = async (input: NewConsumptionInput) => {
    if (!user || !sheet) return;
    if (sheet === 'new') {
      await run(() => groupsRepository.addConsumption(user.uid, group.id, input), 'Consumición añadida');
    } else if (sheet.userId === user.uid) {
      await run(() => groupsRepository.updateConsumption(user.uid, group.id, sheet, input), 'Consumición actualizada');
    } else if (isAdmin) {
      await run(() => groupsRepository.correctConsumption(user.uid, group.id, sheet, input), 'Corrección registrada en el historial');
    }
    rememberVenueProduct(venueKey, input.productId, input.unitPriceCents);
    setSheet(null);
  };

  const close = async () => {
    if (!user) return;
    await run(() => groupsRepository.closeGroup(user.uid, group.id), 'Cuenta del grupo cerrada');
  };

  const removeGroup = async () => {
    if (!user) return;
    if (!window.confirm('¿Eliminar este grupo cerrado? Se borrarán sus consumiciones y ya no aparecerá en el historial.')) return;
    await run(async () => {
      await groupsRepository.deleteGroup(user.uid, group.id);
      navigate('/groups', { replace: true });
    }, 'Grupo eliminado');
  };

  return (
    <div className="column">
      <TotalDisplay cents={group.totalCents} label={active ? 'Total del grupo' : 'Total final del grupo'} />
      <div className="row-between">
        <span className="muted">Desde {formatDateTime(group.openedAt)}</span>
        <span className={`badge ${active ? '' : 'danger'}`}>{active ? 'Activo' : 'Cerrado'}</span>
      </div>

      <Card>
        <div className="row-between">
          <h2 className="card-title" style={{ margin: 0 }}>Invitación</h2>
          <span className="badge">{members.length} miembros</span>
        </div>
        <div className="code-box">{group.inviteCode}</div>
        <div className="qr-invite">
          <div className="qr-invite-frame">
            <QRCode value={buildInviteUrl(group.inviteCode)} size={168} bgColor="#FFFFFF" fgColor="#122033" />
          </div>
          <p className="muted small center"><QrCode size={14} style={{ verticalAlign: 'middle' }} /> Escanea este QR desde «Grupos → Escanear QR» para unirte.</p>
        </div>
        <Button
          variant="secondary"
          block
          onClick={() => void shareText(`Únete a "${group.name}" en La Cuenta Por Favor.\nCódigo: ${group.inviteCode}\n${buildInviteUrl(group.inviteCode)}`)}
        >
          <Share2 size={16} /> Compartir invitación
        </Button>
        <div className="divider" />
        {members.map((m) => (
          <div className="row-between small" key={m.uid} style={{ padding: '6px 0' }}>
            <span>{m.displayName}{m.uid === user?.uid ? ' (tú)' : ''}</span>
            <span className={`badge ${m.role === 'admin' ? '' : 'danger'}`}>{roleLabel(m.role)}</span>
          </div>
        ))}
      </Card>

      {isAdmin ? (
        <Card>
          <h2 className="card-title">Panel del administrador</h2>
          {totals.map((t) => (
            <div key={t.userId} className="mb-1">
              <div className="row-between small">
                <span>{t.displayName}{t.userId === user?.uid ? ' (tú)' : ''}</span>
                <strong>{formatCents(t.totalCents)} · {t.consumptionCount}</strong>
              </div>
              <div className="bar"><span style={{ width: `${(t.totalCents / maxTotal) * 100}%` }} /></div>
            </div>
          ))}
          <div className="divider" />
          <label className="row" style={{ gap: 10, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={group.lockedPrices}
              disabled={!active || pending}
              onChange={(e) => {
                if (!user) return;
                void run(() => groupsRepository.updateGroupSettings(user.uid, group.id, { lockedPrices: e.target.checked }), e.target.checked ? 'Precios bloqueados para miembros' : 'Precios desbloqueados');
              }}
            />
            <span className="small">Bloquear precios (solo el admin puede cambiarlos)</span>
          </label>
          <p className="muted small">Consumiciones totales: {consumptions.length}</p>
          {active ? (
            <Button variant="danger" block onClick={() => void close()} loading={pending}>
              <LockKeyhole size={16} /> Cerrar cuenta del grupo
            </Button>
          ) : (
            <>
              <Banner>El grupo está cerrado. El resumen es definitivo.</Banner>
              {user && canDeleteGroup(group, user.uid) ? (
                <Button variant="danger" block onClick={() => void removeGroup()} loading={pending}>
                  <Trash2 size={16} /> Eliminar grupo
                </Button>
              ) : null}
            </>
          )}
        </Card>
      ) : null}

      {active && membership ? (
        <>
          <Button block size="lg" onClick={() => setSheet('new')}>+ Añadir mi consumición</Button>
          <Button variant="secondary" block onClick={() => setVoiceOpen(true)}>
            <Mic size={16} /> Dictar consumiciones por voz
          </Button>
          <div>
            <p className="muted small">Añadir rápido{venueFavorites.length > 0 ? ' · favoritos del grupo' : ''}</p>
            <QuickAddRow
              products={products}
              consumptions={consumptions}
              favoriteProducts={venueFavorites}
              onAdd={(p) => {
                if (!user) return;
                const fav = venueFavorites.find((f) => f.id === p.id);
                const last = consumptions.filter((c) => c.userId === user.uid && c.productId === p.id).at(-1);
                const cents = last?.unitPriceCents ?? fav?.lastPriceCents ?? p.lastPriceCents ?? p.suggestedPriceCents ?? 0;
                if (cents === 0) {
                  setSheet({
                    id: '', accountId: null, groupId: group.id, userId: user.uid, productId: p.id, productName: p.name,
                    categoryId: p.categoryId, quantity: 1, unitPriceCents: 0, subtotalCents: 0, note: '',
                    createdAt: '', updatedAt: '',
                  });
                  return;
                }
                void run(async () => {
                  await groupsRepository.addConsumption(user.uid, group.id, {
                    productId: p.id, productName: p.name, categoryId: p.categoryId,
                    quantity: 1, unitPriceCents: cents, note: '',
                  });
                  rememberVenueProduct(venueKey, p.id, cents);
                }, `${p.name} añadida`);
              }}
            />
          </div>
        </>
      ) : null}

      <Card>
        <div className="row-between">
          <h2 className="card-title" style={{ margin: 0 }}>Consumiciones</h2>
          <span className="badge">{consumptions.length}</span>
        </div>
        <div className="divider" />
        <ConsumptionList
          consumptions={consumptions}
          products={products}
          memberNames={memberNames}
          editable={(c) => active && !!user && (c.userId === user.uid || isAdmin)}
          canDuplicate={() => active && !!membership}
          onEdit={(c) => setSheet(c)}
          onDuplicate={(c) => {
            if (!user) return;
            void run(async () => {
              await groupsRepository.addConsumption(user.uid, group.id, {
                productId: c.productId,
                productName: c.productName,
                categoryId: c.categoryId,
                quantity: c.quantity,
                unitPriceCents: c.unitPriceCents,
                note: c.note,
              });
              rememberVenueProduct(venueKey, c.productId, c.unitPriceCents);
            }, 'Consumición duplicada');
          }}
          onDelete={(c) => {
            if (user && c.userId === user.uid && window.confirm('¿Eliminar esta consumición?')) {
              void run(() => groupsRepository.deleteConsumption(user.uid, group.id, c), 'Consumición eliminada');
            }
          }}
        />
      </Card>

      <Link to={`/groups/${group.id}/summary`}><button className="btn btn-primary btn-lg btn-block"><ReceiptText size={18} /> Ver resumen</button></Link>

      {activity.length > 0 ? (
        <Card>
          <h2 className="card-title">Historial de movimientos</h2>
          {[...activity].reverse().map((log) => (
            <div key={log.id} className="row-between small">
              <span className="muted">{log.details}</span>
              <span>{formatDateTime(log.createdAt)}</span>
            </div>
          ))}
        </Card>
      ) : null}

      {voiceOpen ? (
        <VoiceConsumptionsSheet
          products={products}
          categories={categories}
          priceLocked={!!group.lockedPrices && !isAdmin}
          onSubmit={async (inputs) => {
            if (!user) return;
            await run(async () => {
              for (const input of inputs) {
                await groupsRepository.addConsumption(user.uid, group.id, input);
              }
            }, `${inputs.length} consumiciones añadidas`);
            setVoiceOpen(false);
          }}
          onClose={() => setVoiceOpen(false)}
          busy={pending}
        />
      ) : null}

      {sheet ? (
        <ConsumptionFormSheet
          products={products}
          categories={categories}
          priceLocked={!!group.lockedPrices && !isAdmin}
          initial={sheet === 'new' ? undefined : {
            productId: sheet.productId,
            productName: sheet.productName,
            categoryId: sheet.categoryId,
            quantity: sheet.quantity,
            unitPriceCents: sheet.unitPriceCents,
            note: sheet.note,
          }}
          title={sheet === 'new' || sheet.userId === user?.uid ? 'Añadir/Editar mi consumición' : 'Corregir consumición (quedará registrado)'}
          onSubmit={submit}
          onClose={() => setSheet(null)}
          busy={pending}
        />
      ) : null}
    </div>
  );
}
