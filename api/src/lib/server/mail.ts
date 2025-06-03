import nodemailer from "nodemailer";
import { env } from "$env/dynamic/private";

export const sendMail = async (
  from: string,
  to: string,
  subject: string,
  emailTemplate: string,
  attachments: {
    filename: string;
    content: string;
    encoding: string;
  }[]
) => {
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT),
    secure: false,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });

  const info = await transporter.sendMail({
    from: `${from} <${env.SMTP_SENDER}>`,
    to,
    subject,
    html: emailTemplate,
    attachments,
  });

  return info.messageId;
};
