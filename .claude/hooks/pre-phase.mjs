// PreToolUse (Write|Edit): a stage's artifact may be written only after the previous stage is approved.
import { block, readHookInput, readState, relativeToRoot } from '../../workflow/hook-utils.mjs';
import { TICKET_ID, STAGES, stageForArtifact } from '../../workflow/stages.mjs';

const input = await readHookInput();
const rel = relativeToRoot(input?.tool_input?.file_path);
if (!rel) process.exit(0);
if (rel === 'workflow/workflow-state.json') process.exit(0);

const docsPrefix = `docs/${TICKET_ID}/`;
const isCode = rel.startsWith('src/');
const isTest = rel.startsWith('__tests__/');
const stage = rel.startsWith(docsPrefix) ? stageForArtifact(rel.slice(docsPrefix.length)) : undefined;
if (!stage && !isCode && !isTest) process.exit(0);

const { state, error } = readState();
if (error) block(`pre-phase: cannot read workflow/workflow-state.json (${error}). Repair it first.`);
const approved = state.approvedStages;

if (stage) {
  if (stage.requires && !approved.includes(stage.requires)) {
    block(`pre-phase: cannot write ${rel}: stage "${stage.requires}" is not approved yet (stage "${stage.stage}" requires it).`);
  }
} else {
  const testingDesign = STAGES.find((s) => s.stage === 'testing-design');
  const designApproved = approved.includes('testing-design');
  // Skeleton tests are written during testing-design itself, once planning is approved.
  const skeletonPhase =
    isTest && state.currentStage === 'testing-design' && approved.includes(testingDesign.requires);
  if (!designApproved && !skeletonPhase) {
    block(`pre-phase: cannot write ${rel}: "testing-design" must be approved before touching src/ or __tests__/.`);
  }
}
