import nodemailer from 'nodemailer';
import { env } from '../config/env';

const transport = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: false });

/** Never throws: a mail outage must not undo a committed change. Returns whether it was sent. */
export async function sendMail(to: string, subject: string, text: string) {
  try {
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
    return true;
  } catch (err) {
    console.error('Email send failed:', (err as Error).message);
    return false;
  }
}
