'use server';

import { unstable_rethrow } from 'next/navigation';
import { applyPlan, proposePlan, type PlanChoice, type PlanView } from '@/lib/actions/plan';
import { attempt, type ActionResult } from '@/lib/actions/result';
import { runAction, sessionDeps } from '@/lib/actions/server';
import { parseAreaFilter } from '@/lib/area';
import { WRITES } from '@/lib/cache/tags';
import { calendarGatewayFor } from '@/lib/calendar/server';
import { DEFAULT_TZ } from '@/lib/time';

const run = runAction;
const tz = () => process.env.APP_TZ || DEFAULT_TZ;

/** «Planificar mi día»: proposals only, nothing is saved. No AI. */
export async function planMyDay(area: string): Promise<ActionResult<PlanView>> {
  return attempt(
    async () => {
      const { userId, deps } = await sessionDeps();
      return proposePlan({ items: deps.items, calendar: () => calendarGatewayFor(userId) }, parseAreaFilter(area, undefined), new Date(), tz());
    },
    'No he podido mirar tu día. Inténtalo de nuevo.',
    unstable_rethrow,
  );
}

/** The proposals Marc kept: each task gets today at its time. */
export async function confirmPlan(choices: PlanChoice[]): Promise<ActionResult<number>> {
  return run(WRITES.item, (deps) => applyPlan(deps, Array.isArray(choices) ? choices : [], new Date(), tz()), 'No se ha podido guardar el plan. Revisa la conexión e inténtalo de nuevo.');
}
