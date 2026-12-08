import "server-only";

import nodemailer, { type Transporter } from "nodemailer";

export type EmailAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
};

export type SendEmailParams = {
  to: string | string[];
  bcc?: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
};

export type SendEmailResult = {
  provider: "smtp" | "webhook";
  messageId?: string;
};

type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
};

let cachedConfigKey: string | null = null;
let cachedTransporter: Transporter | null = null;

function readSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT?.trim() || "465");
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM_EMAIL?.trim() || user;

  if (!host || !Number.isInteger(port) || port <= 0 || !user || !pass || !from) {
    return null;
  }

  return { host, port, user, pass, from };
}

function getTransporter(config: SmtpConfig): Transporter {
  const key = `${config.host}:${config.port}:${config.user}`;
  if (cachedTransporter && cachedConfigKey === key) {
    return cachedTransporter;
  }

  cachedConfigKey = key;
  cachedTransporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  return cachedTransporter;
}

export function getMailTransportStatus(): {
  configured: boolean;
  provider: "smtp" | "webhook" | "none";
  host?: string;
  from?: string;
} {
  const smtp = readSmtpConfig();
  if (smtp) {
    return { configured: true, provider: "smtp", host: smtp.host, from: smtp.from };
  }
  if (process.env.MAIL_WEBHOOK_URL?.trim()) {
    return { configured: true, provider: "webhook" };
  }
  return { configured: false, provider: "none" };
}

export async function verifySmtpConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const smtp = readSmtpConfig();
  if (!smtp) {
    if (process.env.MAIL_WEBHOOK_URL?.trim()) {
      return {
        ok: true,
        message: "Modo webhook de desenvolvimento ativo (MAIL_WEBHOOK_URL).",
      };
    }
    return {
      ok: false,
      message:
        "SMTP não configurado. Defina SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM_EMAIL.",
    };
  }

  try {
    const transporter = getTransporter(smtp);
    await transporter.verify();
    return {
      ok: true,
      message: `Conexão SMTP validada com sucesso (${smtp.host}:${smtp.port} como ${smtp.user}).`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message: `Falha na autenticação SMTP (${smtp.host}): ${detail}`,
    };
  }
}

export async function sendTransactionalEmail(
  params: SendEmailParams,
): Promise<SendEmailResult> {
  const smtp = readSmtpConfig();
  if (smtp) {
    const transporter = getTransporter(smtp);
    const info = await transporter.sendMail({
      from: smtp.from,
      to: params.to,
      bcc: params.bcc && params.bcc.length > 0 ? params.bcc : undefined,
      replyTo: params.replyTo?.trim() || undefined,
      subject: params.subject,
      text: params.text,
      html: params.html,
      attachments: params.attachments?.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: att.contentType,
      })),
    });

    return {
      provider: "smtp",
      messageId: info.messageId,
    };
  }

  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: params.to,
        bcc: params.bcc,
        replyTo: params.replyTo,
        subject: params.subject,
        text: params.text,
        html: params.html,
        attachments: (params.attachments ?? []).map((a) => ({
          filename: a.filename,
          contentType: a.contentType,
          size: a.content.length,
        })),
      }),
    });

    if (!response.ok) {
      throw new Error(`MAIL_WEBHOOK_URL retornou HTTP ${response.status}.`);
    }

    return { provider: "webhook", messageId: `webhook:${Date.now()}` };
  }

  throw new Error(
    "SMTP Zoho não configurado. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM_EMAIL no ambiente.",
  );
}
