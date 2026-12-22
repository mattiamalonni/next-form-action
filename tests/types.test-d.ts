// Checked by `npm run typecheck`, never executed.

import { type } from "arktype";
import { useActionState } from "react";
import * as v from "valibot";
import { expectTypeOf } from "vitest";
import { z } from "zod";
import { type FieldName, useFormAction } from "../src/index.js";
import { createFormAction, createFormActionFactory } from "../src/server.js";

const schema = z.object({
  email: z.string(),
  count: z.string().transform(Number),
  birthday: z.date().optional(),
  address: z.object({ city: z.string() }),
  items: z.array(z.object({ name: z.string() })),
});

type Input = z.input<typeof schema>;
expectTypeOf<FieldName<Input>>().toEqualTypeOf<
  | "email"
  | "count"
  | "birthday"
  | "address"
  | "address.city"
  | "items"
  | `items.${number}`
  | `items.${number}.name`
>();
expectTypeOf<FieldName<void>>().toEqualTypeOf<string>();
expectTypeOf<FieldName<unknown>>().toEqualTypeOf<string>();

interface Tree {
  label: string;
  children: Tree[];
}
expectTypeOf<"children.0.label">().toExtend<FieldName<Tree>>();

const save = createFormAction({
  schema,
  sensitive: ["address.city"],
  handler: async ({ input, context }) => {
    expectTypeOf(input).toEqualTypeOf<z.output<typeof schema>>();
    expectTypeOf(context).toEqualTypeOf<undefined>();
    return { id: input.count };
  },
});

createFormAction({
  schema,
  handler: ({ invalid }) => {
    if (Math.random() > 0.5)
      throw invalid({ "address.city": "Unknown", "items.0.name": ["Taken"] });
    // @ts-expect-error unknown field
    throw invalid({ adress: "Unknown" });
  },
});

// Every member of a union contributes its fields.
expectTypeOf<
  FieldName<{ kind: "a"; one: string } | { kind: "b"; two?: { three: string } | undefined }>
>().toEqualTypeOf<"kind" | "one" | "two" | "two.three">();

createFormAction({
  schema: type({ name: "string", age: "string.numeric.parse" }),
  sensitive: ["age"],
  handler: ({ input }) => expectTypeOf(input).toEqualTypeOf<{ name: string; age: number }>(),
});
createFormAction({
  schema: v.object({ age: v.pipe(v.string(), v.transform(Number)) }),
  sensitive: ["age"],
  handler: ({ input }) => expectTypeOf(input).toEqualTypeOf<{ age: number }>(),
});

// @ts-expect-error "adress" is not a field
createFormAction({ schema, sensitive: ["adress"], handler: () => {} });

const logout = createFormAction({
  handler: ({ input }) => expectTypeOf(input).toEqualTypeOf<FormData>(),
});
createFormActionFactory({ context: async () => ({ userId: 1 }) })({
  schema,
  handler: ({ context }) => expectTypeOf(context).toEqualTypeOf<{ userId: number }>(),
});

export function useTypes() {
  // @ts-expect-error the schema of another action
  useFormAction(save, { schema: z.object({ other: z.string() }) });

  const { state, submit, getFieldProps } = useFormAction(save, {
    schema,
    onSuccess: (data) => expectTypeOf(data).toEqualTypeOf<{ id: number }>(),
  });
  if (state.status === "success") expectTypeOf(state.data).toEqualTypeOf<{ id: number }>();
  if (state.status === "error") expectTypeOf(state.message).toEqualTypeOf<string>();
  expectTypeOf(state.fieldErrors?.["address.city"]).toEqualTypeOf<string[] | undefined>();
  expectTypeOf(state.fieldErrors?.["items.0.name"]).toEqualTypeOf<string[] | undefined>();
  // @ts-expect-error unknown field
  state.fieldErrors?.adress;

  getFieldProps("items.0.name");
  getFieldProps("items[]");
  // @ts-expect-error unknown field
  getFieldProps("adress");
  // @ts-expect-error a string is expected before the transform
  submit({ email: "", count: 1, address: { city: "" }, items: [] });

  useFormAction(logout).submit();
  useActionState(save, { status: "idle" });
}
