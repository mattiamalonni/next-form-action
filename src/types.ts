type Leaf =
  | string
  | number
  | bigint
  | boolean
  | symbol
  | null
  | undefined
  | Date
  | Blob
  | ((...args: never[]) => unknown);

// `unknown extends T` holds for both `any` and `unknown`. The depth cap keeps recursive types finite.
type Path<T, Depth extends unknown[] = []> = unknown extends T
  ? string
  : Depth["length"] extends 5
    ? string
    : T extends Leaf
      ? never
      : T extends readonly (infer Item)[]
        ? `${number}` | `${number}.${Path<Item, [...Depth, unknown]>}`
        : {
            [Key in keyof T & (string | number)]-?:
              | `${Key}`
              | `${Key}.${Path<T[Key], [...Depth, unknown]>}`;
          }[keyof T & (string | number)];

/**
 * The name of a form field, derived from the input of the schema.
 * Nested values use dots: `"address.city"`, `"items.0.name"`.
 * Any string is accepted when the action has no schema.
 */
export type FieldName<Input> = [Input] extends [void] ? string : Path<Input>;

/** Error messages by field name. */
export type FieldErrors<Input = unknown> = { readonly [Name in FieldName<Input>]?: string[] };

/** Error messages as you write them: one or more for each field. */
export type FieldErrorsInit<Input = unknown> = {
  readonly [Name in FieldName<Input>]?: string | string[] | undefined;
};

/** The text the user submitted, by field name. Files and sensitive fields are never included. */
export type FieldValues<Input = unknown> = {
  readonly [Name in FieldName<Input>]?: string | string[];
};

/** Nothing has been submitted yet. */
export interface IdleState {
  readonly status: "idle";
  readonly data?: undefined;
  readonly message?: undefined;
  readonly fieldErrors?: undefined;
  readonly values?: undefined;
}

/** The handler returned. */
export interface SuccessState<Data = unknown> {
  readonly status: "success";
  /** What the handler returned. */
  readonly data: Data;
  readonly message?: undefined;
  readonly fieldErrors?: undefined;
  readonly values?: undefined;
}

/** Validation failed, or the handler threw. */
export interface ErrorState<Input = unknown> {
  readonly status: "error";
  readonly data?: undefined;
  /** A message about the submission as a whole. Always safe to show. */
  readonly message: string;
  readonly fieldErrors: FieldErrors<Input>;
  /**
   * What the user submitted, to fill the form again when it is sent without JavaScript.
   * Missing when the action was called with an object instead of form data.
   */
  readonly values?: FieldValues<Input> | undefined;
}

export type ActionState<Data = unknown, Input = unknown> =
  IdleState | SuccessState<Data> | ErrorState<Input>;

/**
 * A server action created by `createFormAction`.
 * Pass it to `useFormAction`, or directly to React's `useActionState`.
 */
export type FormAction<Data = unknown, Input = unknown> = (
  previousState: ActionState<Data, Input>,
  payload: FormData | Input,
) => Promise<ActionState<Data, Input>>;
