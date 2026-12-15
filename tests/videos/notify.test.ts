import { describe, expect, it } from 'vitest';
import { noticeHtml } from '@/lib/videos/notify';

const item = (title: string, data: Record<string, unknown> = {}) => ({ id: 'v1', title, data });
const APP = 'https://cerebro.app';

describe('noticeHtml', () => {
  it('guardado: título en negrita, categoría y enlace a la ficha', () => {
    expect(noticeHtml({ kind: 'done', item: item('Bowl <pollo>', { category: 'Fit' }) }, APP)).toBe(
      'Guardado: <b>Bowl &lt;pollo&gt;</b> · Fit\n<a href="https://cerebro.app/videos?item=v1">Abrir la ficha</a>',
    );
  });

  it('los demás avisos', () => {
    expect(noticeHtml({ kind: 'failed', item: item('Reel de Instagram') }, APP)).toContain('No he podido procesar el vídeo');
    expect(noticeHtml({ kind: 'failed', item: item('Reel de Instagram') }, APP)).toContain('Reintentar');
    expect(noticeHtml({ kind: 'not_video', item: item('Reel de Instagram') }, APP)).toContain('No es un vídeo: lo he guardado en Enlaces');
    expect(noticeHtml({ kind: 'cookies', item: item('x') }, APP)).toBe('Instagram pide renovar la sesión: actualiza las cookies (docs/videos.md)');
  });
});
