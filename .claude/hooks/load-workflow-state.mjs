// SessionStart: print the current workflow state so the session starts oriented.
import process from 'node:process';
import { readState } from '../../workflow/hook-utils.mjs';
import { STAGE_NAMES } from '../../workflow/stages.mjs';

const { state, error } = readState();
if (error) {
  process.stdout.write(
    `WARNING: workflow/workflow-state.json is missing or corrupt (${error}). Ask the human before continuing.\n`,
  );
  process.exit(0);
}

const approved = state.approvedStages;
const done = STAGE_NAMES.every((s) => approved.includes(s));
let next;
if (done) next = 'All stages approved. Project complete.';
else if (state.status === 'AWAITING_APPROVAL') next = `Review the ${state.currentStage} artifact and reply "approve" or request changes.`;
else if (state.status === 'IN_PROGRESS') next = `Continue the ${state.currentStage} stage.`;
else next = `Start the ${state.currentStage} stage (run /sdlc).`;

process.stdout.write(
  [
    `Workflow ${state.workflowId}`,
    `Current stage: ${state.currentStage} (${state.status})`,
    `Approved stages: ${approved.length ? approved.join(', ') : 'none'}`,
    `Blockers: ${state.blockers?.length ? state.blockers.join('; ') : 'none'}`,
    `Next action: ${next}`,
  ].join('\n') + '\n',
);
