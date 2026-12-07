import { describe, expect, it } from 'vitest';
import { formatLongDate } from '@/lib/time';
import { ago, itemMetaLine } from '@/lib/format';

describe('formatLongDate', () => {
  it('names 2026-10-21 as a Wednesday in Spanish', () => {
    expect(formatLongDate(new Date('2026-10-21T10:00:00Z'))).toBe('miércoles, 21 de octubre');
  });

  it('uses the Madrid day, not the UTC day, near midnight', () => {
    // 23:30 UTC on the 21st is already 01:30 on the 22nd in Madrid (CEST).
    expect(formatLongDate(new Date('2026-10-21T23:30:00Z'))).toBe('jueves, 22 de octubre');
  });
});

describe('pie de la hoja: creado y última actividad', () => {
  it('ago: hoy, ayer, días, semanas, meses y años', () => {
    expect(ago('2026-12-07', '2026-12-07')).toBe('hoy');
    expect(ago('2026-12-06', '2026-12-07')).toBe('ayer');
    expect(ago('2026-12-01', '2026-12-07')).toBe('hace 6 días');
    expect(ago('2026-11-16', '2026-12-07')).toBe('hace 3 semanas');
    expect(ago('2026-08-07', '2026-12-07')).toBe('hace 4 meses');
    expect(ago('2023-12-07', '2026-12-07')).toBe('hace 3 años');
  });

  it('itemMetaLine: la actividad solo sale si es de otro día que la creación', () => {
    expect(itemMetaLine({ createdAt: '2026-11-03T10:00:00Z', updatedAt: '2026-11-03T18:00:00Z' }, '2026-12-07')).toBe('Creado el 3 de noviembre');
    expect(itemMetaLine({ createdAt: '2026-11-03T10:00:00Z', updatedAt: '2026-11-20T10:00:00Z' }, '2026-12-07')).toBe(
      'Creado el 3 de noviembre · Última actividad hace 2 semanas',
    );
    expect(itemMetaLine({ createdAt: '2026-12-07T08:00:00Z', updatedAt: '2026-12-07T08:00:00Z' }, '2026-12-07')).toBe('Creado hoy');
  });
});
