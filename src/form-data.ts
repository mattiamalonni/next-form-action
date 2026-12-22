type Branch = Map<string, Branch | Leaf>;
type Leaf = FormDataEntryValue | FormDataEntryValue[];

const LIST_SUFFIX = "[]";
const PASSWORD_LIKE = /passw(or)?d|pwd/i;

/** The name of the field that an input belongs to: `tags` for `tags[]`. */
export function baseName(inputName: string): string {
  return inputName.endsWith(LIST_SUFFIX) ? inputName.slice(0, -LIST_SUFFIX.length) : inputName;
}

interface Field {
  name: string;
  /** The name ended with `[]` or was submitted more than once. */
  isList: boolean;
  values: FormDataEntryValue[];
}

function readFields(formData: FormData): Field[] {
  const fields = new Map<string, Field>();

  for (const [key, value] of formData) {
    // React adds its own hidden fields to forms that work without JavaScript.
    if (key.startsWith("$ACTION_")) continue;

    const isList = key.endsWith(LIST_SUFFIX);
    const name = baseName(key);
    let field = fields.get(name);
    if (!field) {
      field = { name, isList, values: [] };
      fields.set(name, field);
    }
    // Browsers submit an empty, unnamed file when a file input is left blank.
    if (typeof value !== "string" && value.size === 0 && value.name === "") continue;
    field.values.push(value);
    field.isList ||= isList || field.values.length > 1;
  }

  return [...fields.values()];
}

/**
 * Turns form data into the object that a schema expects:
 * - `address.city` becomes a nested object, `items.0.name` an array of objects;
 * - `tags[]`, or a name submitted more than once, becomes an array;
 * - file inputs left blank are omitted.
 */
export function parseFormData(formData: FormData): Record<string, unknown> {
  const root: Branch = new Map();

  for (const { name, isList, values } of readFields(formData)) {
    const [first] = values;
    const leaf = isList ? values : first;
    if (leaf === undefined) continue;

    const path = name.split(".");
    if (path.includes("__proto__")) continue;

    const key = path.pop() as string;
    let branch = root;
    for (const segment of path) {
      let next = branch.get(segment);
      if (!(next instanceof Map)) {
        next = new Map();
        branch.set(segment, next);
      }
      branch = next;
    }
    branch.set(key, leaf);
  }

  return toObject(root);
}

function toObject(branch: Branch): Record<string, unknown> {
  return Object.fromEntries([...branch].map(([key, node]) => [key, toValue(node)]));
}

function toValue(node: Branch | Leaf): unknown {
  if (!(node instanceof Map)) return node;

  // Only indexes without gaps make an array, so that a forged `items.999999999` cannot allocate a huge one.
  const isArray = [...node.keys()].every((_, index) => node.has(String(index)));
  if (!isArray) return toObject(node);
  return Array.from({ length: node.size }, (_, index) =>
    toValue(node.get(String(index)) as Branch | Leaf),
  );
}

/** The submitted text that is safe to send back to the browser, by field name. */
export function readValues(
  formData: FormData,
  sensitive: readonly string[] = [],
): Record<string, string | string[]> {
  const isSensitive = (name: string) =>
    PASSWORD_LIKE.test(name) ||
    sensitive.some((field) => name === field || name.startsWith(`${field}.`));

  const values: [string, string | string[]][] = [];
  for (const field of readFields(formData)) {
    if (isSensitive(field.name)) continue;
    const text = field.values.filter((value) => typeof value === "string");
    const [first] = text;
    if (field.isList) values.push([field.name, text]);
    else if (first !== undefined) values.push([field.name, first]);
  }
  return Object.fromEntries(values);
}
