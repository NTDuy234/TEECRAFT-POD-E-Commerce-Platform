import nodemailer from "nodemailer";
import { env } from "../config/env.js";

// Avoid repeated failed Gmail logins when the sender setup is incomplete.
const incompleteGmail = env.mailHost.toLowerCase() === "smtp.gmail.com" &&
  (!env.mailUser || env.mailPass.length !== 16);
if (incompleteGmail) {
  console.error("[TeeCraft] Gmail cần MAIL_USER và MAIL_PASS là mật khẩu ứng dụng 16 ký tự.");
}

const transporter = nodemailer.createTransport({
  host: env.mailHost,
  port: env.mailPort,
  secure: env.mailSecure,
  requireTLS: Boolean(env.mailUser) && !env.mailSecure,
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
  ...(env.mailUser
    ? {
        auth: {
          user: env.mailUser,
          pass: env.mailPass,
        },
      }
    : {}),
});

export async function checkMailTransport(): Promise<boolean> {
  if (incompleteGmail) return false;
  try {
    return await transporter.verify();
  } catch {
    return false;
  }
}

export async function sendMail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ delivered: boolean; error?: string }> {
  if (incompleteGmail) return { delivered: false, error: "SMTP configuration incomplete" };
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
