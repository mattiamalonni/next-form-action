import type { FieldErrorsInit } from "./types.js";

export interface ActionErrorOptions extends ErrorOptions {
  /** Messages for specific fields, by field name. */
  fieldErrors?: FieldErrorsInit;
}

/**
 * An expected failure. Throw it from a handler to show `message` to the user, or leave it out to use
 * the validation message.
 * The message of any other error stays on the server.
 *
 * @example
 * throw new ActionError("Could not sign up.", {
 *   fieldErrors: { email: "This email is already registered." },
 * });
 */
export class ActionError extends Error {
  override readonly name = "ActionError";
  readonly fieldErrors: Record<string, string[]>;

  constructor(message = "", { fieldErrors = {}, ...options }: ActionErrorOptions = {}) {
    super(message, options);
    this.fieldErrors = Object.fromEntries(
      Object.entries(fieldErrors).flatMap(([name, messages]) =>
        messages === undefined ? [] : [[name, [messages].flat()]],
      ),
    );
  }
}
