import { Resend } from "resend";

export async function sendInviteVerificationEmail(params: {
  to: string;
  recipientName: string;
  pollTitle: string;
  inviteUrl: string;
  pin: string;
  customMessage?: string;
}): Promise<{ ok: true; id?: string } | { ok: false; error: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error: "RESEND_API_KEY is not configured in environment variables.",
    };
  }

  const from = process.env.RESEND_FROM_EMAIL || "Forma Studio <onboarding@resend.dev>";
  const resend = new Resend(apiKey);

  const safeName = params.recipientName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safePoll = params.pollTitle.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeCustom = params.customMessage
    ? params.customMessage
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n/g, "<br/>")
    : null;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#09090b; color:#fafafa; padding:32px 20px;">
      <div style="max-width:480px; margin:0 auto; background:#18181b; border:1px solid #27272a; border-radius:24px; padding:28px;">
        <p style="margin:0 0 8px; font-size:12px; color:#a1a1aa; text-transform:uppercase; letter-spacing:0.08em;">Forma Studio</p>
        <h1 style="margin:0 0 12px; font-size:22px; font-weight:700; color:#fafafa;">${safePoll}</h1>
        <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#d4d4d8;">
          ${safeCustom ?? `Hi ${safeName}, you're invited to participate. Use your personal link and 4-digit PIN below.`}
        </p>
        <div style="background:#09090b; border:1px solid #27272a; border-radius:16px; padding:16px; text-align:center; margin-bottom:20px;">
          <p style="margin:0 0 6px; font-size:11px; color:#a1a1aa; text-transform:uppercase; letter-spacing:0.08em;">Your Verification PIN</p>
          <p style="margin:0; font-size:28px; font-weight:700; letter-spacing:0.25em; font-family:monospace; color:#fafafa;">${params.pin}</p>
        </div>
        <a href="${params.inviteUrl}" style="display:block; text-align:center; background:#fafafa; color:#09090b; text-decoration:none; font-weight:600; font-size:14px; padding:13px 20px; border-radius:999px;">
          Open Your Personal Link →
        </a>
      </div>
    </div>
  `;

  try {
    const result = await resend.emails.send({
      from,
      to: params.to,
      subject: `Your invite & PIN for ${params.pollTitle}`,
      html,
    });
    if (result.error) {
      return { ok: false, error: result.error.message || "Failed to send email." };
    }
    return { ok: true, id: result.data?.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send email via Resend.",
    };
  }
}
