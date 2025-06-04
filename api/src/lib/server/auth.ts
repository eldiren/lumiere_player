import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { sendMail } from "$lib/server/mail";
import { env } from "$env/dynamic/private";
import { username } from "better-auth/plugins";
import { db } from "$lib/server/mongo";

if (!db) {
  throw new Error("Database not connected");
}

export const auth = betterAuth({
  database: mongodbAdapter(db),
  baseURL: env.BETTER_AUTH_URL,
  advanced: {
    defaultCookieAttributes: {
      secure: true,
      httpOnly: true,
      sameSite: "none",
      partitioned: true
    }
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      await sendMail(
        "Lumiere Player",
        user.email,
        "Reset Password",
        `
        <h1>Password Reset Request</h1>
        <p>${user.name}, you requested a password reset at ${new Date().toLocaleDateString("en-US")}</p>
        <p>Click this <a href="${url}">link</a> to approve the change, or you can safely ignore this email if you did not request this change.</p>`,
        []
      );
    }
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendMail(
        "Lumiere Player",
        user.email,
        "Welcome to Lumiere Player, verify your email",
        `
      <h1>Email Verification</h1>
      <p>Thank you for signing up ${user.name}. Can you please verify your email by clicking the this <a href="${url}">link</a>.</p>`,
        []
      );
    }
  },
  user: {
    changeEmail: {
      enabled: true,
      sendChangeEmailVerification: async ({ user, newEmail, url }) => {
        await sendMail(
          "Lumiere Player",
          user.email,
          "Approve email change",
          `
          <h1>Email Change Request</h1>
          <p>You requested an email change to ${newEmail} at ${new Date().toLocaleDateString("en-US")}</p>
          <p>Click the link to approve the change: ${url}, or you can safely ignore this email if you did not request this change.</p>`,
          []
        );
      }
    },
    modelName: "users",
    additionalFields: {
      profileimg: { type: "string" },
      roles: { type: "number[]", defaultValue: [], input: false }
    }
  },
  session: {
    modelName: "usersessions"
  },
  plugins: [username()]
});
