// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type FormAction, type UseFormActionOptions, useFormAction } from "../src/index.js";
import { createFormAction } from "../src/server.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const schema = z.object({
  email: z.email("Invalid email"),
  password: z.string().min(3, "Too short"),
  plan: z.string(),
  tags: z.array(z.string()).default([]),
});
type Input = z.input<typeof schema>;
type Data = { email: string; tags: string[] };

const save = createFormAction({
  schema,
  handler: ({ input: { email, tags }, invalid }): Data => {
    if (email === "taken@b.co") throw invalid({ email: "Taken" });
    if (email === "both@b.co") throw invalid({ email: "Taken", password: "Leaked" });
    return { email, tags };
  },
});

interface TestFormProps extends UseFormActionOptions<Data, Input> {
  action?: FormAction<Data, Input>;
}

function TestForm({ action = save, ...options }: TestFormProps) {
  const form = useFormAction(action, options);
  return (
    <form {...form.getFormProps()} noValidate>
      <output>{form.state.status}</output>
      <p>{form.state.message}</p>
      <input type="hidden" {...form.getFieldProps("email")} name="ignored" />
      <input aria-label="Email" {...form.getFieldProps("email", { defaultValue: "initial" })} />
      <p {...form.getErrorProps("email")} />
      <input aria-label="Password" type="password" {...form.getFieldProps("password")} />
      <p {...form.getErrorProps("password")} />
      <select aria-label="Plan" {...form.getFieldProps("plan", { defaultValue: "free" })}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      {["a", "b"].map((tag) => (
        <input
          key={tag}
          aria-label={tag}
          {...form.getFieldProps("tags[]", {
            type: "checkbox",
            value: tag,
            ...(tag === "a" && { defaultChecked: true }),
          })}
        />
      ))}
      <button type="submit">Save</button>
      <button type="reset">Clear</button>
      <button type="button" onClick={form.reset}>
        Dismiss
      </button>
    </form>
  );
}

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const click = (text: string) => userEvent.click(screen.getByText(text));
const fill = async (label: string, text: string) => {
  await userEvent.clear(field(label));
  await userEvent.type(field(label), text);
};
const fieldValues = () => ({
  email: field("Email").value,
  password: field("Password").value,
  plan: field("Plan").value,
  tags: ["a", "b"].filter((tag) => field(tag).checked),
});

const initial = { email: "initial", password: "", plan: "free", tags: ["a"] };

async function fillEverything(email: string) {
  await fill("Email", email);
  await fill("Password", "secret");
  await userEvent.selectOptions(field("Plan"), "pro");
  await userEvent.click(field("a"));
  await userEvent.click(field("b"));
}

describe("submitting a form", () => {
  it("keeps every field after an error, passwords included", async () => {
    render(<TestForm />);
    expect(fieldValues()).toEqual(initial);
    await fillEverything("taken@b.co");
    await click("Save");
    await screen.findByText("Taken");
    expect(fieldValues()).toEqual({
      email: "taken@b.co",
      password: "secret",
      plan: "pro",
      tags: ["b"],
    });
  });

  it("goes back to the initial values after a success, even if there was an error before", async () => {
    render(<TestForm />);
    await fillEverything("taken@b.co");
    await click("Save");
    await screen.findByText("Taken");
    await fill("Email", "a@b.co");
    await click("Save");
    await screen.findByText("success");
    expect(fieldValues()).toEqual(initial);
  });

  it("lets the user clear the form after an error", async () => {
    render(<TestForm />);
    await fillEverything("taken@b.co");
    await click("Save");
    await screen.findByText("Taken");
    await click("Clear");
    expect(field("Password").value).toBe("");
  });

  it("connects the error to its field and focuses it", async () => {
    render(<TestForm />);
    expect(field("Email").getAttribute("aria-invalid")).toBeNull();
    await fill("Password", "secret");
    await click("Save");
    const error = await screen.findByText("Invalid email");
    expect(field("Email").getAttribute("aria-invalid")).toBe("true");
    expect(field("Email").getAttribute("aria-describedby")).toBe(error.id);
    expect(document.activeElement).toBe(field("Email"));
  });

  it("shows a message when the server cannot be reached, and can try again", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const action = vi.fn(save).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<TestForm action={action} connectionMessage="Offline" />);
    await fillEverything("a@b.co");
    await click("Save");
    await screen.findByText("Offline");
    expect(log).toHaveBeenCalledOnce();
    expect(fieldValues()).toMatchObject({ email: "a@b.co", password: "secret" });
    await click("Save");
    await screen.findByText("success");
  });

  it("does not send the previous state back to the server", async () => {
    const action = vi.fn(save);
    render(<TestForm action={action} />);
    await click("Save");
    await screen.findByText("Invalid email");
    await click("Save");
    await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(action.mock.calls[1]?.[0]).toEqual({ status: "idle" });
  });

  it("dismisses the result without changing the fields", async () => {
    render(<TestForm />);
    await fillEverything("taken@b.co");
    await click("Save");
    await screen.findByText("Taken");
    await click("Dismiss");
    expect(screen.getByText("idle")).toBeTruthy();
    expect(screen.queryByText("Taken")).toBeNull();
    expect(fieldValues()).toMatchObject({ email: "taken@b.co", tags: ["b"] });
    await click("Save");
    await screen.findByText("Taken");
  });
});

describe("callbacks", () => {
  it("run once per submission, in Strict Mode too", async () => {
    const onSuccess = vi.fn();
    const onError = vi.fn();
    render(<TestForm onSuccess={onSuccess} onError={onError} />, { wrapper: StrictMode });

    await click("Save");
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    await click("Save");
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));

    await fill("Email", "a@b.co");
    await fill("Password", "secret");
    await click("Save");
    await screen.findByText("success");
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith({ email: "a@b.co", tags: ["a"] });
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("run for every queued submission, with their latest version, after unmounting too", async () => {
    const finish: (() => void)[] = [];
    const action: FormAction<number, { id: number }> = async (_state, payload) => {
      await new Promise<void>((resolve) => finish.push(resolve));
      return { status: "success", data: (payload as { id: number }).id };
    };
    const stale = vi.fn();
    const onSuccess = vi.fn();
    const { result, rerender, unmount } = renderHook(
      (props: { onSuccess: (id: number) => void }) => useFormAction(action, props),
      { initialProps: { onSuccess: stale } },
    );

    act(() => {
      result.current.submit({ id: 1 });
      result.current.submit({ id: 2 });
    });
    expect(result.current.isPending).toBe(true);
    rerender({ onSuccess });
    await act(async () => finish[0]?.());
    unmount();
    await act(async () => finish[1]?.());
    expect(onSuccess.mock.calls).toEqual([[1], [2]]);
    expect(stale).not.toHaveBeenCalled();
  });
});

describe("validating in the browser", () => {
  it("does not call the action while the input is invalid", async () => {
    const action = vi.fn(save);
    const onError = vi.fn();
    render(
      <TestForm action={action} schema={schema} onError={onError} validationMessage="Fix it" />,
    );
    await fill("Email", "a@b.co");
    await click("Save");
    expect(screen.getByText("Too short")).toBeTruthy();
    expect(screen.getByText("Fix it")).toBeTruthy();
    expect(document.activeElement).toBe(field("Password"));
    expect(onError).toHaveBeenCalledOnce();
    expect(action).not.toHaveBeenCalled();

    await fill("Password", "secret");
    await click("Save");
    await screen.findByText("success");
    expect(action).toHaveBeenCalledOnce();
  });

  it("updates an error while the user corrects it, and never shows new ones", async () => {
    render(<TestForm schema={schema} />);
    await fill("Password", "x");
    expect(screen.queryByText("Too short")).toBeNull();

    await click("Save");
    expect(screen.getByText("Invalid email")).toBeTruthy();
    await fill("Password", "secret");
    expect(screen.queryByText("Too short")).toBeNull();
    expect(screen.getByText("Invalid email")).toBeTruthy();
    await fill("Email", "a@b.co");
    expect(screen.getByText("idle")).toBeTruthy();
    await fill("Email", "nope");
    expect(screen.queryByText("Invalid email")).toBeNull();
  });

  it("updates the errors of related fields together", async () => {
    render(
      <TestForm
        schema={schema.refine((input) => input.password === input.plan, {
          path: ["email"],
          message: "Password and plan differ",
        })}
      />,
    );
    await fillEverything("a@b.co");
    await click("Save");
    expect(screen.getByText("Password and plan differ")).toBeTruthy();
    await fill("Password", "pro");
    expect(screen.queryByText("Password and plan differ")).toBeNull();
    expect(screen.getByText("idle")).toBeTruthy();
  });

  it("keeps a message about the whole form until it is solved", async () => {
    render(
      <TestForm
        schema={schema.refine((input) => input.password === input.plan, "Password and plan differ")}
      />,
    );
    await fillEverything("a@b.co");
    await click("Save");
    await userEvent.type(field("Password"), "x");
    expect(screen.getByText("Password and plan differ")).toBeTruthy();
    await fill("Password", "pro");
    expect(screen.queryByText("Password and plan differ")).toBeNull();
  });

  it("keeps an error of the server when another field changes", async () => {
    render(<TestForm schema={schema} />);
    await fillEverything("taken@b.co");
    await click("Save");
    await screen.findByText("Taken");
    await fill("Password", "another");
    expect(screen.getByText("Taken")).toBeTruthy();
  });

  it("clears only the changed field when the server found several errors", async () => {
    render(<TestForm schema={schema} />);
    await fillEverything("both@b.co");
    await click("Save");
    await screen.findByText("Leaked");
    await fill("Password", "another");
    expect(screen.queryByText("Leaked")).toBeNull();
    expect(screen.getByText("Taken")).toBeTruthy();
  });

  it("clears an error of the server when its field changes", async () => {
    render(<TestForm schema={schema} />);
    await fillEverything("taken@b.co");
    await click("Save");
    await screen.findByText("Taken");
    await userEvent.type(field("Email"), "m");
    expect(screen.queryByText("Taken")).toBeNull();
    expect(fieldValues()).toMatchObject({ email: "taken@b.com", password: "secret", tags: ["b"] });
  });

  it("leaves async schemas to the server", async () => {
    const action = vi.fn(save);
    render(<TestForm action={action} schema={schema.refine(async () => false)} />);
    await fillEverything("a@b.co");
    await click("Save");
    await screen.findByText("success");
    expect(action).toHaveBeenCalledOnce();
  });
});
