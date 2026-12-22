"use client";

import { useFormAction } from "next-form-action";
import { signup } from "./actions";
import { signupSchema } from "./signup-schema";

const TOPICS = ["react", "next", "typescript"];

export function SignupForm() {
  const { state, isPending, reset, getFormProps, getFieldProps, getErrorProps } = useFormAction(
    signup,
    { schema: signupSchema, onSuccess: (data) => console.log("Signed up", data.email) },
  );

  if (state.status === "success") {
    return (
      <>
        <p role="status">
          Signed up {state.data.email}. Topics: {state.data.topics.join(", ") || "none"}. Avatar:{" "}
          {state.data.avatar ?? "none"}.
        </p>
        <button type="button" onClick={reset}>
          Sign up someone else
        </button>
      </>
    );
  }

  return (
    <form {...getFormProps()} noValidate>
      {state.status === "error" && <p role="alert">{state.message}</p>}

      <label>
        Email <input type="email" {...getFieldProps("email")} />
      </label>
      <p {...getErrorProps("email")} />

      <label>
        Password <input type="password" {...getFieldProps("password")} />
      </label>
      <p {...getErrorProps("password")} />

      <label>
        Confirm password <input type="password" {...getFieldProps("confirmPassword")} />
      </label>
      <p {...getErrorProps("confirmPassword")} />

      <label>
        Plan{" "}
        <select {...getFieldProps("plan", { defaultValue: "" })}>
          <option value="">Choose…</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
        </select>
      </label>
      <p {...getErrorProps("plan")} />

      <label>
        City <input {...getFieldProps("address.city")} />
      </label>
      <p {...getErrorProps("address.city")} />

      <label>
        Avatar <input type="file" {...getFieldProps("avatar")} />
      </label>
      <p {...getErrorProps("avatar")} />

      <fieldset>
        <legend>Topics</legend>
        {TOPICS.map((topic) => (
          <label key={topic}>
            <input {...getFieldProps("topics[]", { type: "checkbox", value: topic })} /> {topic}
          </label>
        ))}
      </fieldset>
      <p {...getErrorProps("topics")} />

      <label>
        <input {...getFieldProps("terms", { type: "checkbox" })} /> I accept the terms
      </label>
      <p {...getErrorProps("terms")} />

      <button type="submit" disabled={isPending}>
        {isPending ? "Signing up…" : "Sign up"}
      </button>
    </form>
  );
}
