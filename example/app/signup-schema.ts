import { z } from "zod";

// Actions and forms share it, so it cannot be in a "use server" file.
export const signupSchema = z
  .object({
    email: z.email("Enter a valid email."),
    password: z.string().min(8, "Use at least 8 characters."),
    confirmPassword: z.string(),
    plan: z.enum(["free", "pro"], "Choose a plan."),
    address: z.object({ city: z.string().min(1, "Enter your city.") }),
    avatar: z.file("Choose a file.").optional(),
    topics: z.array(z.string()).default([]),
    terms: z.literal("on", "Accept the terms to continue."),
  })
  .refine((input) => input.password === input.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords do not match.",
  });
