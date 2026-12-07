// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { askQuestion } from '@/app/actions/ask';
import { AskScreen } from '@/components/preguntar/AskScreen';
import { fail, ok } from '@/lib/actions/result';
import { makeItem, renderScreen } from './setup';

vi.mock('@/app/actions/ask', () => ({ askQuestion: vi.fn() }));
vi.mock('next/navigation', () => import('./setup').then((m) => m.navigationModule));

const cv = makeItem({ id: 'cv', title: 'Actualizar el CV' });

test('pregunta y enseña la respuesta con de dónde la saca', async () => {
  vi.mocked(askQuestion).mockResolvedValue(ok({ answer: 'Tienes pendiente actualizar el CV.', found: true, sources: [cv] }));
  const { user } = renderScreen(<AskScreen />);
  await user.type(screen.getByLabelText('Tu pregunta'), '¿Qué tengo del CV?');
  await user.click(screen.getByRole('button', { name: 'Preguntar' }));
  expect(await screen.findByText('Tienes pendiente actualizar el CV.')).toBeTruthy();
  expect(screen.getByText('De dónde lo saco')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Actualizar el CV/ }).getAttribute('href')).toBe('/tareas?area=personal');
  expect(askQuestion).toHaveBeenCalledWith('¿Qué tengo del CV?');
});

test('un error se dice en la pantalla', async () => {
  vi.mocked(askQuestion).mockResolvedValue(fail('No he podido responder ahora. Inténtalo dentro de un rato.'));
  const { user } = renderScreen(<AskScreen />);
  await user.click(screen.getByRole('button', { name: '¿Qué libros me han recomendado?' }));
  await user.click(screen.getByRole('button', { name: 'Preguntar' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
});
