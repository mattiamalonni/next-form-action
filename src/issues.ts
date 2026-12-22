import type { SchemaIssue } from "./standard-schema.js";

export const DEFAULT_VALIDATION_MESSAGE = "Please check the highlighted fields.";

/** Groups the issues of a schema by field name. The first issue without a field becomes the message. */
export function groupIssues(issues: readonly SchemaIssue[]) {
  const fieldErrors = new Map<string, string[]>();
  let message: string | undefined;
  for (const issue of issues) {
    const name = fieldNameOf(issue);
    if (name) fieldErrors.set(name, [...(fieldErrors.get(name) ?? []), issue.message]);
    else message ??= issue.message;
  }
  return { message, fieldErrors: Object.fromEntries(fieldErrors) };
}

function fieldNameOf({ path = [] }: SchemaIssue): string {
  return path
    .map((segment) => String(typeof segment === "object" ? segment.key : segment))
    .join(".");
}
