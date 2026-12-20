// Single source of truth: stage order, capstone step and artifacts. All hooks import this file.
export const TICKET_ID = 'LEAF-001';

/** @type {ReadonlyArray<{stage: string, step: number, artifacts: readonly string[], requires: string | null}>} */
export const STAGES = [
  { stage: 'intake', step: 1, artifacts: ['intake-summary.md'], requires: null },
  { stage: 'requirements', step: 1, artifacts: ['requirements.md'], requires: 'intake' },
  { stage: 'architecture', step: 2, artifacts: ['architecture.md'], requires: 'requirements' },
  { stage: 'api-design', step: 2, artifacts: ['api-design.md'], requires: 'architecture' },
  { stage: 'design-review', step: 3, artifacts: ['design-review.md'], requires: 'api-design' },
  { stage: 'planning', step: 4, artifacts: ['impl-plan.md'], requires: 'design-review' },
  { stage: 'testing-design', step: 4, artifacts: ['test-cases.md'], requires: 'planning' },
  { stage: 'development', step: 5, artifacts: ['development-report.md'], requires: 'testing-design' },
  { stage: 'code-review', step: 6, artifacts: ['code-review.md'], requires: 'development' },
  { stage: 'testing', step: 7, artifacts: ['verification.md'], requires: 'code-review' },
  { stage: 'pr-generation', step: 8, artifacts: ['pr-description.md'], requires: 'testing' },
];

/** The story is an input, not a stage artifact. */
export const INPUT_FILES = ['user-story.md', 'run-report.md'];

export const STAGE_NAMES = STAGES.map((s) => s.stage);

/** File names allowed inside docs/<ticket>/. */
export const ALLOWED_DOC_FILES = [...INPUT_FILES, ...STAGES.flatMap((s) => s.artifacts)];

/** Stage that owns an artifact file name, or undefined (e.g. for user-story.md). */
export function stageForArtifact(fileName) {
  return STAGES.find((s) => s.artifacts.includes(fileName));
}
