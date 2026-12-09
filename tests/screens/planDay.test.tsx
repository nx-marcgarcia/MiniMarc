// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { confirmPlan, planMyDay } from '@/app/actions/plan';
import { PlanDay } from '@/components/hoy/PlanDay';
import { ok } from '@/lib/actions/result';
import { renderScreen, router } from './setup';

vi.mock('next/navigation', () => import('./setup').then((m) => m.navigationModule));

test('propone, deja quitar una y pone el resto en el día', async () => {
  vi.mocked(planMyDay).mockResolvedValue(
    ok({
      calendarOk: true,
      proposals: [
        { itemId: 'a', title: 'Llamar al seguro', start: '11:15', end: '11:45', minutes: 30, why: 'Atrasada' },
        { itemId: 'b', title: 'Revisar CV', start: '12:00', end: '12:20', minutes: 20, why: 'Tu prioridad de hoy' },
      ],
    }),
  );
  vi.mocked(confirmPlan).mockResolvedValue(ok(1));
  const { user } = renderScreen(<PlanDay area="personal" />);
  await user.click(screen.getByRole('button', { name: 'Planificar mi día' }));
  expect(await screen.findByText('11:15–11:45')).toBeTruthy();
  expect(planMyDay).toHaveBeenCalledWith('personal');
  await user.click(screen.getByRole('checkbox', { name: /Revisar CV/ }));
  await user.click(screen.getByRole('button', { name: 'Poner en mi día (1)' }));
  await waitFor(() => expect(confirmPlan).toHaveBeenCalledWith([{ itemId: 'a', start: '11:15' }]));
  expect(await screen.findByText('Una tarea en tu día.')).toBeTruthy();
  expect(router.refresh).toHaveBeenCalled();
});
