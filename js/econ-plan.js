// The robots vs. people experiment: three trials, each a different week of
// weather and visitors (a different random seed), and in each trial the same
// park run twice, once kept up by a human crew and once by the robot fleet.
// Both runs in a trial start from the same park on the same seed and the
// same weather, so the difference comes from who does the work.
import { CREW } from './economy.js';

export const PLAN = { SEEDS: [1, 2, 3], DAY: 960, BUDGET: 150 };

export function trialEnvs({ days = 7, visitors = 30, budget = PLAN.BUDGET, crewMax = CREW.MAX_ON_SHIFT } = {}) {
  const jobs = [];
  PLAN.SEEDS.forEach((seed, i) => {
    for (const workforce of ['humans', 'robots']) {
      jobs.push({
        trial: i + 1, steps: days * PLAN.DAY,
        // The example park, with all its signposts; `robotBudget` is what the
        // robots may cost (withSigns adds the signposts' price on top).
        env: { signs: null, closed: [], robotBudget: budget, visitors, rain: 'week', seed, workforce, crewMax },
      });
    }
  });
  return jobs;
}

// The model's environment budget also pays for the signposts.
export const withSigns = (env, model) => ({ ...env, budget: env.robotBudget + model.allSignposts.length * 2 });
