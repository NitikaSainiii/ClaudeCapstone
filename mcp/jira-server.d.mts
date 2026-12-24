export interface JiraIssue {
  key: string;
  url: string;
  title: string;
  description: string;
  issueType: string;
  status: string;
  priority: string;
  labels: string[];
  links: { type: string; issueKey: string }[];
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function validateIssueKey(value: unknown): string | null;
export function normalizeJiraIssue(issue: Record<string, unknown>, baseUrl?: string): JiraIssue;
export function fetchJiraIssue(
  issueKey: unknown,
  fetchLike?: FetchLike,
  env?: Record<string, string | undefined>,
): Promise<JiraIssue>;
export function handleRequest(
  request: unknown,
  fetchLike?: FetchLike,
  env?: Record<string, string | undefined>,
): Promise<Record<string, unknown> | null>;
