# Changelog

## 6.0.0

A complete rewrite focused on forms. The API is not compatible with version 5.

### Fixed

- Importing `next-form-action` failed in version 5.0.0, because the published files contained unresolved `@/` paths.
- The message of unexpected errors was sent to the browser. It now stays on the server.

### Added

- Validation with any Standard Schema library, with typed field errors.
- Optional validation in the browser with the same schema.
- Forms that work before JavaScript loads, and keep their values after an error.
- A message, instead of an error page, when the server cannot be reached.
- Focus on the first field with an error.
- `createFormActionFactory`, to share authentication, error reporting and messages between actions.
- `getFormProps`, `getFieldProps` and `getErrorProps`, which connect a form to its action, values and errors.

### Migrating from version 5

| Version 5                        | Version 6                                                              |
| -------------------------------- | ---------------------------------------------------------------------- |
| `createAction(handler, context)` | `createFormAction({ schema, handler })` from `next-form-action/server` |
| `useAction(action)`              | `useFormAction(action)`                                                |
| `dispatch(data)`                 | `submit(data)`, or `<form {...getFormProps()}>`                        |
| `error("…")`                     | `throw new ActionError("…")`, or `throw invalid({ field: "…" })`       |
| `success("…")`                   | Return a value: it becomes `state.data`                                |
| `state.success`                  | `state.status === "success"`                                           |
| `{ redirect: "/path" }`          | `redirect("/path")` from `next/navigation`                             |
| `{ refresh: true }`              | `refresh()` from `next/cache`                                          |
