"use server";

import { redirect } from "next/navigation";
import { ActionError, createFormAction } from "next-form-action/server";
import { signupSchema } from "./signup-schema";

export const signup = createFormAction({
  schema: signupSchema,
  handler: async ({ input, invalid }) => {
    // Try these addresses to see how each kind of outcome is handled.
    if (input.email === "taken@example.com") {
      throw invalid({ email: "This email is already registered." });
    }
    if (input.email === "banned@example.com") {
      throw new ActionError("This account cannot be created.");
    }
    if (input.email === "crash@example.com") throw new Error("secret database details");
    if (input.email === "redirect@example.com") redirect("/welcome");

    return { email: input.email, topics: input.topics, avatar: input.avatar?.name };
  },
});
