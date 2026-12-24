export type RunGit = (args: string[], repositoryPath: string) => Promise<string>;

export function stripCredentials(text: string): string;
export function handleRequest(
  request: unknown,
  repositoryPath: string,
  runGitLike?: RunGit,
): Promise<Record<string, unknown> | null>;
