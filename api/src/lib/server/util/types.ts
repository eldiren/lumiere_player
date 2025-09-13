import { GraphQLError } from "graphql";
import z from "zod";

export const registerInputSchema = z
  .object({
    password: z.string().min(6).max(32),
    confirmPassword: z.string().min(6).max(32),
    username: z
      .string()
      .regex(/^[a-zA-Z0-9]+$/, "Input must be alphanumeric")
      .min(4)
      .max(20),
    email: z.string().email().min(6).max(140)
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      const msg = "Passwords must match.";
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg, path: ["password"] });
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg, path: ["confirmPassword"] });
    }
  });

export const authInputSchema = z
  .object({
    password: z.string().min(6).max(32),
    username: z.string().min(4).max(20).optional(),
    email: z.string().email().min(6).max(140).optional()
  })
  .superRefine((data, ctx) => {
    if (!data.username && !data.email) {
      const msg = "Username or email must exist";
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg, path: ["username"] });
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg, path: ["email"] });
    }
  });

export const zodToGraphQLError = (error: z.ZodError) => {
  return new GraphQLError("Validation failed", {
    extensions: {
      code: "BAD_USER_INPUT",
      validationErrors: error.errors.map((e) => ({
        path: e.path.join("."),
        message: e.message
      }))
    }
  });
};
