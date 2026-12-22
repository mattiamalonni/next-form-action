"use client";

import { unstable_rethrow } from "next/navigation.js";
import {
  type FormEvent,
  type FormHTMLAttributes,
  type RefCallback,
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { baseName, parseFormData, readValues } from "./form-data.js";
import { DEFAULT_VALIDATION_MESSAGE, groupIssues } from "./issues.js";
import type { StandardSchemaV1 } from "./standard-schema.js";
import type { ActionState, ErrorState, FieldName, FormAction, IdleState } from "./types.js";

export interface UseFormActionOptions<Data, Input> {
  /**
   * Validates in the browser before calling the action, which still validates on the server.
   * Pass the same schema as the action. Schemas with async checks only run on the server.
   */
  schema?: StandardSchemaV1<NoInfer<Input>, unknown>;
  /** Called after each submission that succeeds. */
  onSuccess?: (data: Data) => void;
  /** Called after each submission that fails, on the server or in the browser. */
  onError?: (error: ErrorState<Input>) => void;
  /** The message shown when `schema` finds errors in the browser. */
  validationMessage?: string;
  /** The message shown when the server cannot be reached. */
  connectionMessage?: string;
  /** The URL to submit to before JavaScript loads. See React's `useActionState`. */
  permalink?: string;
}

export interface TextFieldOptions {
  type?: undefined;
  /** The initial value. */
  defaultValue?: string | number | readonly string[] | undefined;
}

export interface CheckableFieldOptions {
  type: "checkbox" | "radio";
  /** What the field submits when checked. Defaults to `"on"`, like in HTML. */
  value?: string;
  /** Whether the field is initially checked. */
  defaultChecked?: boolean | undefined;
}

export interface FormProps {
  ref: RefCallback<HTMLFormElement>;
  action: NonNullable<FormHTMLAttributes<HTMLFormElement>["action"]>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onChange: (event: FormEvent<HTMLFormElement>) => void;
}

interface FieldProps {
  name: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

export interface TextFieldProps extends FieldProps {
  defaultValue: string | number | readonly string[] | undefined;
}

export interface CheckableFieldProps extends FieldProps {
  type: "checkbox" | "radio";
  value: string;
  defaultChecked: boolean;
}

type InputName<Input> = FieldName<Input> | `${FieldName<Input>}[]`;

export interface UseFormActionResult<Data, Input> {
  /** The result of the last submission. */
  state: ActionState<Data, Input>;
  /** Whether a submission is in progress. */
  isPending: boolean;
  /** Runs the action from an event handler, with form data or a typed object. */
  submit: (payload: FormData | Input) => void;
  /** Goes back to the idle state. It does not change the fields. */
  reset: () => void;
  /** Props for the `<form>`. */
  getFormProps: () => FormProps;
  /**
   * Props for an `<input>`, `<select>` or `<textarea>`: its name, its initial value and
   * the attributes that connect it to its error.
   */
  getFieldProps: {
    (name: InputName<Input>, options?: TextFieldOptions): TextFieldProps;
    (name: InputName<Input>, options: CheckableFieldOptions): CheckableFieldProps;
  };
  /** Props for the element that shows the first error of a field. */
  getErrorProps: (name: InputName<Input>) => { id: string; children: string | undefined };
}

type Errors = Partial<Record<string, string[]>>;

const IDLE: IdleState = { status: "idle" };

/**
 * Connects a form to an action created by `createFormAction`.
 *
 * @example
 * const { isPending, getFormProps, getFieldProps, getErrorProps } = useFormAction(subscribe);
 *
 * <form {...getFormProps()}>
 *   <input type="email" {...getFieldProps("email")} />
 *   <p {...getErrorProps("email")} />
 *   <button disabled={isPending}>Subscribe</button>
 * </form>
 */
export function useFormAction<Data, Input>(
  action: FormAction<Data, Input>,
  options: UseFormActionOptions<Data, Input> = {},
): UseFormActionResult<Data, Input> {
  type State = ActionState<Data, Input>;
  type Payload = FormData | Input;

  const {
    schema,
    validationMessage = DEFAULT_VALIDATION_MESSAGE,
    connectionMessage = "Could not send the form. Check your connection and try again.",
    permalink,
  } = options;

  // A submission can end long after the render that started it, so it needs the latest callbacks.
  const latestOptions = useRef(options);
  useLayoutEffect(() => {
    latestOptions.current = options;
  });

  // React resets the form after every action. After an error that would lose what the user typed.
  const keepFields = useRef(false);

  const runInBrowser = async (_previousState: State, payload: Payload): Promise<State> => {
    let result: State;
    try {
      // The previous state would only make the request bigger: the action does not use it.
      result = await action(IDLE, payload);
    } catch (error) {
      // redirect() and similar reach the browser as errors that Next.js has to receive.
      unstable_rethrow(error);
      console.error(error);
      const values = payload instanceof FormData ? readValues(payload) : undefined;
      result = { status: "error", message: connectionMessage, fieldErrors: {}, values } as State;
    }
    keepFields.current = result.status === "error";
    if (result.status === "success") latestOptions.current.onSuccess?.(result.data);
    if (result.status === "error") latestOptions.current.onError?.(result);
    return result;
  };

  // The server needs the action itself to render a form that works before JavaScript loads.
  const [serverState, dispatch, isPending] = useActionState<State, Payload>(
    (typeof window === "undefined" ? action : runInBrowser) as (
      state: Awaited<State>,
      payload: Payload,
    ) => Promise<State>,
    IDLE as Awaited<State>,
    permalink,
  );

  // What to show instead of a server state, until the next one arrives.
  const [override, setOverride] = useState<{ of: State; state: State; isFromBrowser: boolean }>();
  const state = override?.of === serverState ? override.state : serverState;
  const setState = (next: State, isFromBrowser: boolean) =>
    setOverride({ of: serverState, state: next, isFromBrowser });

  const formRef = useRef<HTMLFormElement>(null);
  const attachForm = useCallback((form: HTMLFormElement | null) => {
    formRef.current = form;
    const onReset = (event: Event) => {
      if (keepFields.current && event.target === form) event.preventDefault();
    };
    // React does not call `onReset` props for the resets that it starts.
    form?.addEventListener("reset", onReset);
    return () => {
      form?.removeEventListener("reset", onReset);
      formRef.current = null;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: React has just handled this state, so later resets come from the user.
  useLayoutEffect(() => {
    keepFields.current = false;
  }, [serverState]);

  useEffect(() => {
    if (serverState.status === "error") focusFirstError(formRef.current, serverState.fieldErrors);
  }, [serverState]);

  /** The errors that can be found without the server. */
  const validate = (formData: FormData) => {
    const result = schema?.["~standard"].validate(parseFormData(formData));
    return result && "issues" in result && result.issues ? groupIssues(result.issues) : undefined;
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!schema || event.defaultPrevented) return;
    const form = event.currentTarget;
    const { submitter } = event.nativeEvent as SubmitEvent;
    const formData = new FormData(form, submitter);
    const invalid = validate(formData);
    if (!invalid) return;

    event.preventDefault();
    const error = {
      status: "error",
      message: invalid.message ?? validationMessage,
      fieldErrors: invalid.fieldErrors,
      values: readValues(formData),
    } as ErrorState<Input>;
    setState(error, true);
    focusFirstError(form, error.fieldErrors);
    options.onError?.(error);
  };

  // Checks fields again while the user corrects them, but never shows an error before a submission.
  const onChange = (event: FormEvent<HTMLFormElement>) => {
    if (!schema || state.status !== "error") return;
    const isFromBrowser = override?.of === serverState && override.isFromBrowser;
    const changed = baseName((event.target as HTMLInputElement).name ?? "");
    const errors: Errors = state.fieldErrors;
    // Changing a field can also fix others, like a password and its confirmation. That only applies to
    // errors of this schema: one that only the server can find stays until its own field changes.
    const canRecheck = (name: string) => isFromBrowser || name === changed;
    if (!isFromBrowser && !errors[changed]) return;

    const invalid = validate(new FormData(event.currentTarget));
    const fieldErrors: Errors = Object.fromEntries(
      Object.entries(errors).flatMap(([name, messages]) => {
        const latest = canRecheck(name) ? invalid?.fieldErrors[name] : messages;
        return latest ? [[name, latest]] : [];
      }),
    );
    const isResolved = Object.keys(fieldErrors).length === 0 && invalid?.message !== state.message;
    setState(isResolved ? IDLE : ({ ...state, fieldErrors } as ErrorState<Input>), isFromBrowser);
  };

  const submit = useCallback(
    (payload: Payload) => startTransition(() => dispatch(payload)),
    [dispatch],
  );

  const id = useId();
  const readField = (inputName: string) => {
    const name = baseName(inputName);
    const errors: Errors = state.fieldErrors ?? {};
    return { name, errorId: `${id}-${name}-error`, error: errors[name]?.[0] };
  };

  function getFieldProps(name: InputName<Input>, options?: TextFieldOptions): TextFieldProps;
  function getFieldProps(
    name: InputName<Input>,
    options: CheckableFieldOptions,
  ): CheckableFieldProps;
  function getFieldProps(
    inputName: InputName<Input>,
    options: TextFieldOptions | CheckableFieldOptions = {},
  ): TextFieldProps | CheckableFieldProps {
    const { name, error, errorId } = readField(inputName);
    const fieldProps: FieldProps = {
      name: inputName,
      "aria-invalid": error === undefined ? undefined : true,
      "aria-describedby": error === undefined ? undefined : errorId,
    };
    // Not `state.values`: hiding an error must not change what the fields contain.
    const values: Partial<Record<string, string | string[]>> | undefined = serverState.values;
    const submitted = values?.[name];

    if (options.type === undefined) {
      return { ...fieldProps, defaultValue: submitted ?? options.defaultValue };
    }
    const { type, value = "on", defaultChecked = false } = options;
    return {
      ...fieldProps,
      type,
      value,
      // Browsers leave unchecked fields out, so after a submission a missing value means unchecked.
      defaultChecked: values ? [submitted].flat().includes(value) : defaultChecked,
    };
  }

  return {
    state,
    isPending,
    submit,
    reset: () => setState(IDLE, false),
    getFormProps: () => ({ ref: attachForm, action: dispatch, onSubmit, onChange }),
    getFieldProps,
    getErrorProps: (name) => {
      const { error, errorId } = readField(name);
      return { id: errorId, children: error };
    },
  };
}

function focusFirstError(form: HTMLFormElement | null, errors: Errors) {
  for (const element of form?.elements ?? []) {
    const { name, type } = element as HTMLInputElement;
    if (name && type !== "hidden" && errors[baseName(name)]) {
      (element as HTMLElement).focus();
      return;
    }
  }
}
