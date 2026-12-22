import { unstable_rethrow } from "next/navigation.js";
import { ActionError } from "./action-error.js";
import { parseFormData, readValues } from "./form-data.js";
import { DEFAULT_VALIDATION_MESSAGE, groupIssues } from "./issues.js";
import type { InferInput, InferOutput, StandardSchemaV1 } from "./standard-schema.js";
import type { ErrorState, FieldErrorsInit, FieldName, FormAction } from "./types.js";

type MaybePromise<T> = T | Promise<T>;
type Message = string | (() => MaybePromise<string>);
type OptionalSchema = StandardSchemaV1 | undefined;

/** What the client submits. `void` when the action has no schema. */
type ActionInput<Schema extends OptionalSchema> = Schema extends StandardSchemaV1
  ? InferInput<Schema>
  : void;

/** What the handler receives. */
type HandlerInput<Schema extends OptionalSchema> = Schema extends StandardSchemaV1
  ? InferOutput<Schema>
  : FormData;

export interface FormActionConfig<Schema extends OptionalSchema, Data, Context = undefined> {
  /** Validates the input. Any Standard Schema works: Zod, Valibot, ArkType… */
  schema?: Schema;
  /**
   * Fields that are never sent back to the browser after an error, nested fields included.
   * Names that contain "password", "passwd" or "pwd" are always left out.
   */
  sensitive?: readonly FieldName<ActionInput<Schema>>[];
  /**
   * Runs once the input is valid. What it returns becomes `state.data`.
   * Throw an `ActionError` to report an expected failure.
   */
  handler: (args: {
    /** The output of the schema, or the raw `FormData` when there is none. */
    input: HandlerInput<Schema>;
    /** What the `context` function of the factory returned. */
    context: Context;
    /**
     * Creates an `ActionError` for specific fields, with checked names and the validation message.
     *
     * @example
     * throw invalid({ email: "This email is already registered." });
     */
    invalid: (fieldErrors: FieldErrorsInit<ActionInput<Schema>>) => ActionError;
  }) => MaybePromise<Data>;
}

export interface FormActionFactoryOptions<Context = undefined> {
  /**
   * Runs before every action, ahead of validation. What it returns is passed to the handler.
   * Throw an `ActionError` or call `redirect()` to stop unauthorized requests.
   */
  context?: () => MaybePromise<Context>;
  /** Reports errors that are not an `ActionError`. Defaults to `console.error`. */
  onUnexpectedError?: (error: unknown) => unknown;
  /** The message shown when there is none for the submission as a whole. Use a function to translate it. */
  validationMessage?: Message;
  /** The message shown in place of an unexpected error. Use a function to translate it. */
  unexpectedMessage?: Message;
}

/**
 * Creates a `createFormAction` whose actions share a context, error reporting and messages.
 *
 * @example
 * export const createUserAction = createFormActionFactory({
 *   context: async () => {
 *     const user = await getUser();
 *     if (!user) redirect("/login");
 *     return { user };
 *   },
 * });
 */
export function createFormActionFactory<Context = undefined>({
  context: getContext,
  onUnexpectedError = (error) => console.error(error),
  validationMessage = DEFAULT_VALIDATION_MESSAGE,
  unexpectedMessage = "Something went wrong. Please try again.",
}: FormActionFactoryOptions<Context> = {}) {
  return function createFormAction<Data, Schema extends OptionalSchema = undefined>({
    schema,
    sensitive,
    handler,
  }: FormActionConfig<Schema, Data, Context>): FormAction<Data, ActionInput<Schema>> {
    // The arguments of a server action come from the network: their types are a claim, not a guarantee.
    return async (_previousState, payload: unknown) => {
      const formData = payload instanceof FormData ? payload : undefined;

      try {
        const context = (await getContext?.()) as Context;
        const input = schema
          ? await validate(schema, formData ? parseFormData(formData) : payload)
          : (formData ?? new FormData());
        const data = await handler({
          input: input as HandlerInput<Schema>,
          context,
          invalid: (fieldErrors) => new ActionError("", { fieldErrors }),
        });
        return { status: "success", data };
      } catch (error) {
        let actionError: ActionError;
        if (error instanceof ActionError) {
          actionError = error;
        } else {
          // redirect(), notFound() and similar work by throwing. Next.js has to receive those errors.
          unstable_rethrow(error);
          await onUnexpectedError(error);
          actionError = new ActionError(await resolveMessage(unexpectedMessage));
        }

        return {
          status: "error",
          message: actionError.message || (await resolveMessage(validationMessage)),
          fieldErrors: actionError.fieldErrors,
          values: formData && readValues(formData, sensitive),
        } as ErrorState<ActionInput<Schema>>;
      }
    };
  };
}

/**
 * Creates a server action for `useFormAction` or React's `useActionState`.
 *
 * @example
 * "use server";
 *
 * export const subscribe = createFormAction({
 *   schema: z.object({ email: z.email() }),
 *   handler: async ({ input }) => {
 *     await db.subscribers.insert(input.email);
 *   },
 * });
 */
export const createFormAction = createFormActionFactory();

async function validate(schema: StandardSchemaV1, value: unknown) {
  const result = await schema["~standard"].validate(value);
  if (!result.issues) return result.value;
  const { message, fieldErrors } = groupIssues(result.issues);
  throw new ActionError(message, { fieldErrors });
}

function resolveMessage(message: Message): MaybePromise<string> {
  return typeof message === "function" ? message() : message;
}
