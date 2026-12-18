import { useEffect, useState } from 'react';
import { ArrowRight, Plus, QrCode, Ticket } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { formatCents } from '@/core/money';
import { parseInviteCode } from '@/core/invite';
import { invitationCodeSchema } from '@/domain/services/validators';
import { Banner, Button, Card, EmptyState, Field } from '@/presentation/components/ui';
import { QrScannerSheet } from '@/presentation/components/QrScannerSheet';
import { useAction, useAuth, useGroups } from '@/state/hooks';
import { groupsRepository } from '@/state/repositories';

export function GroupsScreen() {
  const groups = useGroups();
  const { user } = useAuth();
  const { run, pending } = useAction();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Precarga el código si llegamos desde un enlace/QR (?code=...).
  useEffect(() => {
    const raw = searchParams.get('code');
    if (!raw) return;
    const parsed = parseInviteCode(raw);
    if (parsed) setCode(parsed);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const joinWith = async (raw: string) => {
    const normalized = parseInviteCode(raw) ?? raw.trim().toUpperCase();
    const parsed = invitationCodeSchema.safeParse(normalized);
    if (!parsed.success || !user) {
      setCodeError(parsed.success ? '' : 'Código no válido');
      return;
    }
    setCodeError('');
    const groupId = await run(
      () => groupsRepository.joinGroup(user.uid, user.displayName, parsed.data),
      'Te has unido al grupo',
    );
    if (groupId) navigate(`/groups/${groupId}`);
  };

  return (
    <div className="column">
      <Link to="/groups/new"><Button block size="lg"><Plus size={18} /> Crear grupo</Button></Link>

      <Card>
        <h2 className="card-title">Unirse con un código</h2>
        <Field label="Código de invitación" error={codeError}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={10} placeholder="ABC12345" />
        </Field>
        <div className="row">
          <Button variant="secondary" block onClick={() => void joinWith(code)} loading={pending}><Ticket size={16} /> Unirse</Button>
          <Button variant="secondary" block onClick={() => setScanOpen(true)} disabled={pending}><QrCode size={16} /> Escanear QR</Button>
        </div>
      </Card>

      {groups.error ? <Banner>{groups.error}</Banner> : null}

      <Card>
        <h2 className="card-title">Mis grupos</h2>
        <div className="divider" />
        {groups.value.length === 0 ? (
          <EmptyState icon="👥" title="Todavía no perteneces a ningún grupo" text="Crea uno o introduce el código que te hayan compartido." />
        ) : (
          groups.value.map((group) => (
            <Link key={group.id} to={`/groups/${group.id}`}>
              <div className="row-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <strong>{group.name}</strong>
                  <small className="muted" style={{ display: 'block' }}>
                    {group.status === 'active' ? 'Activo' : 'Cerrado'} · código {group.inviteCode}
                  </small>
                </div>
                <div className="right"><strong>{formatCents(group.totalCents)}</strong><ArrowRight size={16} className="muted" /></div>
              </div>
            </Link>
          ))
        )}
      </Card>

      {scanOpen ? (
        <QrScannerSheet
          onCode={(scanned) => {
            setScanOpen(false);
            setCode(scanned);
            void joinWith(scanned);
          }}
          onClose={() => setScanOpen(false)}
        />
      ) : null}
    </div>
  );
}
