# next-form-action

Type-safe Next.js forms with server actions: validation, field errors and progressive enhancement.

- **Validated on the server**, and optionally in the browser, with any [Standard Schema](https://standardschema.dev) library: Zod, Valibot, ArkType…
- **Typed end to end**: input, result and field names are inferred from the action.
- **Works without JavaScript**: forms can be submitted before the page hydrates.
- **Keeps what the user typed** after an error or a lost connection, although React resets the form.
- **Accessible**: errors are connected to their fields, and the first one gets the focus.
- **Safe by default**: unexpected errors and passwords are never sent back to the browser.
- **Small**: no dependencies, built on React's `useActionState`.

```bash
npm install next-form-action
```

Requires Next.js 16 (App Router) and React 19.2 or later. The package is ESM only.

## Quick start

Create the action:

```ts
// app/actions.ts
"use server";

import { createFormAction } from "next-form-action/server";
import { z } from "zod";

export const signup = createFormAction({
  schema: z.object({
    email: z.email("Enter a valid email."),
    password: z.string().min(8, "Use at least 8 characters."),
  }),
  handler: async ({ input, invalid }) => {
    if (await emailExists(input.email)) {
      throw invalid({ email: "This email is already registered." });
    }
    const user = await createUser(input);
    return { id: user.id };
  },
});
```

Use it in a form:

```tsx
// app/signup-form.tsx
"use client";

import { useFormAction } from "next-form-action";
import { signup } from "./actions";

export function SignupForm() {
  const { state, isPending, getFormProps, getFieldProps, getErrorProps } = useFormAction(signup, {
    onSuccess: ({ id }) => console.log("Created user", id),
  });

  return (
    <form {...getFormProps()}>
      {state.status === "error" && <p role="alert">{state.message}</p>}

      <label>
        Email <input type="email" {...getFieldProps("email")} />
      </label>
      <p {...getErrorProps("email")} />

      <label>
        Password <input type="password" {...getFieldProps("password")} />
      </label>
      <p {...getErrorProps("password")} />

      <button disabled={isPending}>Sign up</button>
    </form>
  );
}
```

There is a complete app in [`example`](https://github.com/mattiamalonni/next-form-action/tree/main/example).

## Guide

### Field names

The name of a field decides where its value goes:

| Name                           | Input                             |
| ------------------------------ | --------------------------------- |
| `email`                        | `{ email: "…" }`                  |
| `address.city`                 | `{ address: { city: "…" } }`      |
| `items.0.name`, `items.1.name` | `{ items: [{ name }, { name }] }` |
| `tags[]`                       | `{ tags: ["…"] }`                 |

Use `[]` when a field can have several values, such as a group of checkboxes. Without it, a single checked box gives a string instead of an array. Indexes like `items.0` must start from 0 and have no gaps.

Form data only contains strings and files, so convert numbers and dates in the schema, for example with `z.coerce.number()`. Unchecked checkboxes and blank file inputs are missing from the input; blank text inputs are empty strings. Mind that `z.coerce.number()` turns an empty string into 0.

### Validation in the browser

Pass the schema to the hook to show errors without waiting for the server:

```tsx
const form = useFormAction(signup, { schema: signupSchema });
```

Errors appear when the user submits, and update as the fields are corrected, related ones included: fixing a password also clears the error of its confirmation. The server always validates again. Define the schema in its own file, because a `"use server"` file can only export functions. Schemas with async checks only run on the server.

Browsers also have their own checks for attributes such as `type="email"` and `required`, which run first. Add `noValidate` to the form to only show your messages.

### Default values, checkboxes and selects

Pass defaults through `getFieldProps`, so that they give way to submitted values when the form is sent without JavaScript:

```tsx
<input {...getFieldProps("name", { defaultValue: user.name })} />

<select {...getFieldProps("plan", { defaultValue: user.plan })}>…</select>

<input {...getFieldProps("topics[]", { type: "checkbox", value: "react", defaultChecked: true })} />
```

### Errors

| What happens                    | `message`                                  | `fieldErrors`            |
| ------------------------------- | ------------------------------------------ | ------------------------ |
| The input is invalid            | Generic, or an issue without a field       | The issues of the schema |
| `throw invalid({ email: "…" })` | Generic                                    | The given ones           |
| `throw new ActionError("…")`    | The given one                              | Empty, or the given ones |
| Any other error is thrown       | Generic. The error is logged on the server | Empty                    |
| The server cannot be reached    | Generic                                    | Empty                    |

`invalid` checks the names of the fields. `ActionError` can be thrown from anywhere, such as a function that several actions share.

`redirect()`, `notFound()` and similar Next.js functions work as usual inside a handler. To update data on the page, call `revalidatePath()`, `updateTag()` or `refresh()` from `next/cache`.

### Authentication and shared options

`createFormActionFactory` returns a `createFormAction` with a context and options shared by many actions. Define it in a file **without** `"use server"`:

```ts
// lib/actions.ts
import { createFormActionFactory } from "next-form-action/server";
import { redirect } from "next/navigation";

export const createUserAction = createFormActionFactory({
  // Runs first, before validation.
  context: async () => {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    return { user };
  },
  onUnexpectedError: (error) => Sentry.captureException(error),
  unexpectedMessage: async () => (await getTranslations("errors"))("unexpected"),
});
```

```ts
// app/actions.ts
"use server";

export const rename = createUserAction({
  schema: z.object({ name: z.string().min(1) }),
  handler: ({ input, context }) => renameUser(context.user.id, input.name),
});
```

Contexts are plain functions. To add requirements, such as an admin role, call one from another.

### Passing other values

Add a hidden input, such as `<input type="hidden" name="postId" value={post.id} />`, and include it in the schema. Like any other input it comes from the browser, so check in the handler that the user is allowed to use it.

### Submitting without a form

`submit` runs the action from an event handler. It takes form data or an object that matches the schema:

```tsx
const { submit, isPending } = useFormAction(deletePost);

<button disabled={isPending} onClick={() => submit({ postId: post.id })}>
  Delete
</button>;
```

### Sensitive fields

After an error, the action returns the submitted text, to fill the form again when there is no JavaScript. It never returns files, nor do fields whose name contains `password`, `passwd` or `pwd`. List any others:

```ts
createFormAction({ schema, sensitive: ["cardNumber"], handler });
```

### Testing

Actions are functions. Call them with an idle state and the input:

```ts
const state = await signup({ status: "idle" }, { email: "nope", password: "12345678" });

expect(state.fieldErrors).toEqual({ email: ["Enter a valid email."] });
```

## API

### `next-form-action/server`

#### `createFormAction({ schema?, sensitive?, handler })`

Returns a server action.

- `schema`: any Standard Schema. Without it, `input` is the raw `FormData`.
- `sensitive`: names of fields that are never sent back to the browser.
- `handler({ input, context, invalid })`: what it returns becomes `state.data`, so it must be [serializable](https://react.dev/reference/rsc/use-server#serializable-parameters-and-return-values).

#### `createFormActionFactory({ context?, onUnexpectedError?, validationMessage?, unexpectedMessage? })`

Returns a `createFormAction` with shared options. Messages can be strings or functions, also async.

#### `new ActionError(message?, { fieldErrors?, cause? })`

An expected failure, shown to the user.

### `next-form-action`

#### `useFormAction(action, options?)`

Options:

- `schema`: validates in the browser too.
- `onSuccess(data)` and `onError(error)`: called after each submission, even if the component is gone by then.
- `validationMessage` and `connectionMessage`: the messages for errors found in the browser and for a server that cannot be reached.
- `permalink`: the URL to submit to before JavaScript loads. See [`useActionState`](https://react.dev/reference/react/useActionState).

Returns:

- `state`: the result of the last submission. Check `state.status`:
  - `"idle"`: nothing submitted yet;
  - `"success"`: has `data`;
  - `"error"`: has `message`, `fieldErrors` and `values`.
- `isPending`: whether a submission is in progress.
- `submit(payload)`: runs the action from an event handler.
- `reset()`: goes back to `"idle"`, without changing the fields.
- `getFormProps()`: props for the form.
- `getFieldProps(name, options?)`: props for an input, select or textarea.
- `getErrorProps(name)`: props for the element that shows the first error of a field. All of them are in `state.fieldErrors`.

The actions also work with React's `useActionState(action, { status: "idle" })`.

The types `ActionState`, `FormAction`, `FieldName`, `FieldErrors`, `FieldErrorsInit` and `FieldValues` are exported from both entry points.

## Contributing

```bash
npm install
npm run build
npm run dev -w example
```

Before opening a pull request, run `npm run format`, `npm run typecheck`, `npm test` and `npm run test:e2e`. The last one needs `npx playwright install` once.

## License

[MIT](./LICENSE)
