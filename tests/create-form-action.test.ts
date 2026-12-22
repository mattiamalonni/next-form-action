import { type } from "arktype";
import { notFound, redirect } from "next/navigation.js";
import * as v from "valibot";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { IdleState } from "../src/index.js";
import { ActionError, createFormAction, createFormActionFactory } from "../src/server.js";

const idle: IdleState = { status: "idle" };

function formDataOf(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) formData.append(name, value);
  return formData;
}

describe("createFormAction", () => {
  const schema = z.object({ email: z.email("Invalid email"), age: z.coerce.number().min(18) });

  it("passes the schema output to the handler and returns its result", async () => {
    const action = createFormAction({ schema, handler: ({ input }) => ({ next: input.age + 1 }) });
    expect(await action(idle, formDataOf({ email: "a@b.co", age: "20" }))).toEqual({
      status: "success",
      data: { next: 21 },
    });
  });

  it("returns field errors and submitted values without calling the handler", async () => {
    const handler = vi.fn();
    const action = createFormAction({ schema, sensitive: ["age"], handler });
    expect(await action(idle, formDataOf({ email: "nope", age: "20" }))).toEqual({
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors: { email: ["Invalid email"] },
      values: { email: "nope" },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("validates plain objects too, and does not echo them", async () => {
    const action = createFormAction({ schema, handler: () => "ok" });
    expect(await action(idle, { email: "a@b.co", age: 20 })).toMatchObject({ data: "ok" });

    const state = await action(idle, { email: "nope", age: 20 });
    expect(state.status).toBe("error");
    expect(state.values).toBeUndefined();
  });

  it("uses an issue without a path as the message", async () => {
    const action = createFormAction({
      schema: z.object({ a: z.string(), b: z.string() }).refine((o) => o.a === o.b, "No match"),
      handler: () => {},
    });
    expect(await action(idle, formDataOf({ a: "1", b: "2" }))).toMatchObject({
      message: "No match",
      fieldErrors: {},
    });
  });

  it("gives the raw form data to handlers without a schema", async () => {
    const action = createFormAction({ handler: ({ input }) => input.get("name") });
    expect(await action(idle, formDataOf({ name: "Ada" }))).toMatchObject({ data: "Ada" });
    expect(await action(idle)).toMatchObject({ data: null });
    // A forged request can send anything.
    expect(await action(idle, { name: "Ada" } as never)).toMatchObject({ data: null });
  });

  it("reports an ActionError to the user", async () => {
    const action = createFormAction({
      schema,
      handler: () => {
        throw new ActionError("Could not sign up", { fieldErrors: { email: "Taken" } });
      },
    });
    expect(await action(idle, formDataOf({ email: "a@b.co", age: "20" }))).toEqual({
      status: "error",
      message: "Could not sign up",
      fieldErrors: { email: ["Taken"] },
      values: { email: "a@b.co", age: "20" },
    });
  });

  it("reports invalid fields with the validation message", async () => {
    const action = createFormAction({
      schema,
      handler: ({ invalid }) => {
        throw invalid({ email: "Taken", age: undefined });
      },
    });
    expect(await action(idle, formDataOf({ email: "a@b.co", age: "20" }))).toMatchObject({
      message: "Please check the highlighted fields.",
      fieldErrors: { email: ["Taken"] },
    });
  });

  it("logs unexpected errors and never sends their message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("password for db is hunter2");
    const action = createFormAction({
      handler: () => {
        throw error;
      },
    });
    const state = await action(idle, formDataOf({}));
    expect(state).toMatchObject({ message: "Something went wrong. Please try again." });
    expect(JSON.stringify(state)).not.toContain("hunter2");
    expect(log).toHaveBeenCalledExactlyOnceWith(error);
    log.mockRestore();
  });

  it.each([
    ["redirect", () => redirect("/login")],
    ["notFound", () => notFound()],
  ])("lets %s() through to Next.js", async (_name, handler) => {
    await expect(createFormAction({ handler })(idle)).rejects.toHaveProperty(
      "digest",
      expect.stringMatching(/^NEXT_/),
    );
  });
});

describe("createFormActionFactory", () => {
  it("passes the context to the handler", async () => {
    const createUserAction = createFormActionFactory({ context: async () => ({ user: "ada" }) });
    const action = createUserAction({ handler: ({ context }) => context.user });
    expect(await action(idle)).toMatchObject({ data: "ada" });
  });

  it("stops before validation when the context throws", async () => {
    const validate = vi.fn(() => true);
    const createUserAction = createFormActionFactory({
      context: () => {
        throw new ActionError("Sign in first");
      },
    });
    const action = createUserAction({ schema: z.any().refine(validate), handler: () => {} });
    expect(await action(idle, formDataOf({}))).toMatchObject({ message: "Sign in first" });
    expect(validate).not.toHaveBeenCalled();
  });

  it("customizes messages and error reporting", async () => {
    const onUnexpectedError = vi.fn();
    const create = createFormActionFactory({
      onUnexpectedError,
      validationMessage: async () => "Controlla i campi",
      unexpectedMessage: "Riprova",
    });
    const error = new Error("boom");
    const failing = create({
      handler: () => {
        throw error;
      },
    });
    const invalid = create({ schema: z.object({ name: z.string() }), handler: () => {} });

    expect(await failing(idle)).toMatchObject({ message: "Riprova" });
    expect(onUnexpectedError).toHaveBeenCalledExactlyOnceWith(error);
    expect(await invalid(idle, formDataOf({}))).toMatchObject({ message: "Controlla i campi" });
  });
});

describe.each([
  [
    "Zod",
    z.object({
      name: z.string().min(1),
      items: z.array(z.object({ code: z.string().regex(/^\d+$/) })),
    }),
  ],
  [
    "Valibot",
    v.object({
      name: v.pipe(v.string(), v.minLength(1)),
      items: v.array(v.object({ code: v.pipe(v.string(), v.regex(/^\d+$/)) })),
    }),
  ],
  ["ArkType", type({ name: "string > 0", items: type({ code: /^\d+$/ }).array() })],
])("with %s", (_name, schema) => {
  const action = createFormAction({ schema, handler: ({ input }) => input.items[0]?.code });

  it("returns the errors by field name", async () => {
    const state = await action(idle, formDataOf({ name: "", "items.0.code": "x" }));
    expect(state.fieldErrors).toEqual({
      name: [expect.any(String)],
      "items.0.code": [expect.any(String)],
    });
  });

  it("accepts valid input", async () => {
    const state = await action(idle, formDataOf({ name: "Ada", "items.0.code": "42" }));
    expect(state).toEqual({ status: "success", data: "42" });
  });
});
