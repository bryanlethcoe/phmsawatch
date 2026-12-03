import { Resend } from "resend";
import { logError } from "@/lib/db";

let client: Resend | null = null;

export function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  if (!client) client = new Resend(key);
  return client;
}

export async function addSubscriberToResend(email: string): Promise<{ synced: boolean; contactId?: string }> {
  const resend = getResend();
  const segmentId = process.env.RESEND_SEGMENT_ID;
  if (!resend || !segmentId) return { synced: false };

  const created = await resend.contacts.create({
    email,
    unsubscribed: false,
    segments: [{ id: segmentId }],
  });
  if (!created.error && created.data?.id) {
    return { synced: true, contactId: created.data.id };
  }

  const added = await resend.contacts.segments.add({ email, segmentId });
  if (!added.error) {
    return { synced: true, contactId: added.data?.id };
  }

  await logError("resend.contacts", created.error ?? added.error, { email });
  return { synced: false };
}

export interface SponsorInquiryMail {
  id: string;
  name: string;
  email: string;
  company?: string | null;
  website?: string | null;
  message: string;
}

export async function emailSponsorInquiry(inquiry: SponsorInquiryMail): Promise<{ emailed: boolean }> {
  const resend = getResend();
  const from = process.env.RESEND_FROM_EMAIL;
  const recipients = [process.env.OWNER_EMAIL, process.env.BOT_INBOX_EMAIL]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  const unique = [...new Set(recipients)];
  if (!resend || !from || unique.length === 0) return { emailed: false };

  const text = [
    `New sponsor inquiry ${inquiry.id}`,
    ``,
    `Name: ${inquiry.name}`,
    `Email: ${inquiry.email}`,
    `Company: ${inquiry.company || "—"}`,
    `Website: ${inquiry.website || "—"}`,
    ``,
    inquiry.message,
  ].join("\n");

  const result = await resend.emails.send(
    {
      from,
      to: unique,
      replyTo: inquiry.email,
      subject: `PHMSA Watch sponsor inquiry from ${inquiry.name}`,
      text,
    },
    { idempotencyKey: `sponsor-inquiry/${inquiry.id}` },
  );

  if (result.error) {
    await logError("resend.emails", result.error, { inquiryId: inquiry.id });
    return { emailed: false };
  }
  return { emailed: true };
}
