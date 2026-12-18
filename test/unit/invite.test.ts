import { describe, expect, it } from 'vitest';
import { buildInviteUrl, parseInviteCode } from '@/core/invite';

describe('códigos de invitación QR', () => {
  it('genera una URL de invitación con el código', () => {
    const url = buildInviteUrl('ABC123');
    expect(url).toContain('#/groups?code=ABC123');
  });

  it('extrae el código de una URL de la app', () => {
    expect(parseInviteCode('https://example.com/lacuenta_porfavor/#/groups?code=abc123')).toBe('ABC123');
  });

  it('acepta un código plano', () => {
    expect(parseInviteCode('  ab12cd  ')).toBe('AB12CD');
  });

  it('rechaza texto inválido', () => {
    expect(parseInviteCode('hola')).toBeNull();
    expect(parseInviteCode('')).toBeNull();
  });
});
