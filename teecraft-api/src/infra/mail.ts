import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transporter = nodemailer.createTransport({
  host: env.mailHost,
  port: env.mailPort,
  secure: env.mailSecure,
  ...(env.mailUser
    ? {
        auth: {
          user: env.mailUser,
          pass: env.mailPass,
        },
      }
    : {}),
});

export async function sendMail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ delivered: boolean; error?: string }> {
  try {
    await transporter.sendMail({
      from: env.mailFrom,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { delivered: true };
  } catch (err) {
    return {
      delivered: false,
      error: err instanceof Error ? err.message : "SMTP send failed",
    };
  }
}
