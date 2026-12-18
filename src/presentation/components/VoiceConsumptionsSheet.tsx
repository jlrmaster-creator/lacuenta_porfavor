import { useEffect, useMemo, useState } from 'react';
import { Mic, MicOff, Sparkles, X } from 'lucide-react';
import type { Category, Product } from '@/domain/entities';
import type { NewConsumptionInput } from '@/domain/ports';
import { formatCents, parseEuroToCents } from '@/core/money';
import { rememberVoiceAlias, resolveVoiceAlias } from '@/core/voiceAliases';
import {
  parseVoiceConsumptions,
  type VoiceConsumptionDraft,
} from '@/domain/services/voiceConsumptions';
import { useSpeechRecognition } from '@/presentation/hooks/useSpeechRecognition';
import { Banner, Button, Field } from './ui';

interface Props {
  products: Product[];
  categories: Category[];
  title?: string;
  onSubmit: (inputs: NewConsumptionInput[]) => Promise<void> | void;
  onClose: () => void;
  busy?: boolean;
  priceLocked?: boolean;
}

interface EditableDraft extends VoiceConsumptionDraft {
  key: string;
  productNameInput: string;
  priceInput: string;
  quantityInput: string;
  error: string;
}

function toEditable(draft: VoiceConsumptionDraft, index: number): EditableDraft {
  return {
    ...draft,
    key: `${index}-${draft.spokenName}`,
    productNameInput: draft.productName,
    priceInput: (draft.unitPriceCents / 100).toFixed(2).replace('.', ','),
    quantityInput: String(draft.quantity),
    error: draft.warning ?? '',
  };
}

export function VoiceConsumptionsSheet({
  products,
  categories,
  title = 'Dictar consumiciones',
  onSubmit,
  onClose,
  busy,
  priceLocked,
}: Props) {
  const speech = useSpeechRecognition();
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<EditableDraft[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (speech.transcript) setText(speech.transcript);
  }, [speech.transcript]);

  useEffect(() => {
    if (speech.error) setError(speech.error);
  }, [speech.error]);

  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  );

  const analyze = () => {
    setError(null);
    const parsed = parseVoiceConsumptions(text, products, resolveVoiceAlias);
    if (parsed.length === 0) {
      setDrafts([]);
      setError('No se encontraron consumiciones. Prueba: «dos cervezas tres euros, un café uno coma cinco». También puedes escribirlo a mano.');
      return;
    }
    setDrafts(parsed.map(toEditable));
  };

  const updateDraft = (key: string, patch: Partial<EditableDraft>) => {
    setDrafts((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const chooseProduct = (key: string, productId: string) => {
    if (!productId) {
      updateDraft(key, { productId: '', productNameInput: '', categoryId: '', error: '' });
      return;
    }
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    const patch: Partial<EditableDraft> = {
      productId: product.id,
      productNameInput: product.name,
      categoryId: product.categoryId,
      error: '',
    };
    if (priceLocked && product.suggestedPriceCents !== null) {
      patch.priceInput = (product.suggestedPriceCents / 100).toFixed(2).replace('.', ',');
    }
    const current = drafts.find((d) => d.key === key);
    if (current?.spokenName) rememberVoiceAlias(current.spokenName, product.name);
    updateDraft(key, patch);
  };

  const save = async () => {
    setError(null);
    if (drafts.length === 0) {
      setError('Primero analiza la frase.');
      return;
    }
    const inputs: NewConsumptionInput[] = [];
    const problems: string[] = [];
    const checked = drafts.map((item) => {
      const quantity = Number(item.quantityInput);
      const cents = parseEuroToCents(item.priceInput);
      const productName = item.productNameInput.trim();
      let issue = '';
      if (!productName) issue = 'Falta el producto';
      else if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) issue = 'Cantidad no válida';
      else if (cents === null || cents < 0) issue = 'Precio no válido';
      if (issue) {
        problems.push(issue);
        return { ...item, error: issue };
      }
      const product = products.find((p) => p.id === item.productId);
      if (product && item.spokenName) rememberVoiceAlias(item.spokenName, product.name);
      inputs.push({
        productId: item.productId,
        productName: product?.name ?? productName,
        categoryId: item.categoryId || product?.categoryId || '',
        quantity,
        unitPriceCents: cents ?? 0,
        note: '',
      });
      return { ...item, error: '' };
    });
    setDrafts(checked);
    if (problems.length > 0) {
      setError('Revisa las consumiciones marcadas antes de guardar.');
      return;
    }
    await onSubmit(inputs);
    try {
      const total = inputs.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
      const first = inputs[0];
      const msg = first && inputs.length === 1
        ? `He apuntado ${first.quantity} ${first.productName} por ${(first.unitPriceCents / 100).toFixed(2).replace('.', ',')} euros.`
        : `He apuntado ${inputs.length} consumiciones por un total de ${(total / 100).toFixed(2).replace('.', ',')} euros.`;
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(msg);
        u.lang = 'es-ES';
        window.speechSynthesis.speak(u);
      }
    } catch { /* confirmación por voz opcional */ }
  };

  const totalCents = drafts.reduce((sum, item) => {
    const quantity = Number(item.quantityInput);
    const cents = parseEuroToCents(item.priceInput);
    return Number.isInteger(quantity) && quantity > 0 && cents !== null ? sum + quantity * cents : sum;
  }, 0);

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" />
        <div className="row-between">
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><X size={18} /></button>
        </div>

        <p className="muted small">
          Di o escribe producto y precio con una pausa entre ellos: «dos cervezas tres euros, un café uno coma cinco». No hace falta decir «coma»; el precio se aplica por unidad.
        </p>

        <div className="voice-dictate-row">
          <Button
            variant={speech.listening ? 'danger' : 'secondary'}
            onClick={() => (speech.listening ? speech.stop() : speech.start())}
            disabled={!speech.supported || busy}
          >
            {speech.listening ? <MicOff size={16} /> : <Mic size={16} />}
            {speech.listening ? 'Detener dictado' : 'Dictar con la voz'}
          </Button>
          {!speech.supported ? <span className="muted small">Tu navegador no soporta dictado (habitual en iPhone/iOS). Escribe la frase a mano y pulsa «Analizar frase».</span> : null}
        </div>

        <Field label="Frase dictada">
          <textarea
            id="voice-phrase"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            placeholder="dos cervezas tres euros, una botella de agua uno coma cinco euros, dos cafés tres euros"
          />
        </Field>

        <Button block onClick={analyze} disabled={!text.trim() || busy}>
          <Sparkles size={16} /> Analizar frase
        </Button>

        {error ? <div style={{ marginTop: 12 }}><Banner>{error}</Banner></div> : null}

        {drafts.length > 0 ? (
          <div className="voice-results">
            <div className="row-between">
              <h3 className="card-title" style={{ margin: 0 }}>Revisa antes de guardar</h3>
              <span className="badge">{drafts.length}</span>
            </div>
            {drafts.map((item, index) => (
              <div className="voice-item" key={item.key}>
                <div className="row-between small">
                  <strong>Consumición {index + 1}</strong>
                  <strong>{formatCents((Number(item.quantityInput) || 0) * (parseEuroToCents(item.priceInput) ?? 0))}</strong>
                </div>
                <label className="voice-label">Producto</label>
                <select
                  value={item.productId}
                  onChange={(event) => chooseProduct(item.key, event.target.value)}
                  disabled={busy}
                >
                  <option value="">Texto libre</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}{categoryNames.get(product.categoryId) ? ` · ${categoryNames.get(product.categoryId)}` : ''}
                    </option>
                  ))}
                </select>
                {!item.productId ? (
                  <input
                    value={item.productNameInput}
                    onChange={(event) => updateDraft(item.key, { productNameInput: event.target.value })}
                    placeholder="Nombre del producto"
                    aria-label={`Nombre de la consumición ${index + 1}`}
                    disabled={busy}
                  />
                ) : null}
                <div className="voice-item-row">
                  <Field label="Cantidad" error={item.error && item.error.includes('Cantidad') ? item.error : undefined}>
                    <input
                      value={item.quantityInput}
                      onChange={(event) => updateDraft(item.key, { quantityInput: event.target.value })}
                      inputMode="numeric"
                      aria-label={`Cantidad de la consumición ${index + 1}`}
                      disabled={busy}
                    />
                  </Field>
                  <Field label="Precio unitario (€)" error={item.error && item.error.includes('Precio') ? item.error : undefined}>
                    <input
                      value={item.priceInput}
                      onChange={(event) => updateDraft(item.key, { priceInput: event.target.value })}
                      inputMode="decimal"
                      aria-label={`Precio de la consumición ${index + 1}`}
                      disabled={busy || !!priceLocked}
                    />
                  </Field>
                </div>
                {item.error && !item.error.includes('Cantidad') && !item.error.includes('Precio') ? (
                  <span className="field-error">{item.error}</span>
                ) : null}
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setDrafts((current) => current.filter((draft) => draft.key !== item.key))}
                  disabled={busy}
                >
                  Quitar
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="divider" />
        <div className="row-between">
          <span className="muted">Total de la vista previa</span>
          <strong>{formatCents(totalCents)}</strong>
        </div>
        <div className="voice-actions">
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button onClick={() => void save()} disabled={drafts.length === 0} loading={busy}>
            Guardar {drafts.length > 0 ? `${drafts.length} consumiciones` : ''}
          </Button>
        </div>
      </div>
    </div>
  );
}
