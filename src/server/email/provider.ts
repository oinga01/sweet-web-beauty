// Resend REST API (https://resend.com/docs/api-reference/emails/send-email).
// A plain fetch keeps the dependency surface small and the behaviour explicit.

export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EmailSendError";
  }
}

export interface OutgoingEmail {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: string }[];
}

export async function sendViaResend(apiKey: string, email: OutgoingEmail, idempotencyKey: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({
        from: email.from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        ...(email.headers ? { headers: email.headers } : {}),
        ...(email.attachments?.length ? { attachments: email.attachments } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new EmailSendError(`network: ${error instanceof Error ? error.message : "error"}`, true);
  }
  const body = (await response.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null;
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new EmailSendError(`resend ${response.status}: ${body?.message ?? body?.name ?? response.statusText}`.slice(0, 300), retryable);
  }
  return body?.id ?? "";
}
