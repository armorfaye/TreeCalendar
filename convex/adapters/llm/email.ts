import type { RawEvent } from "../../lib/rawEvent";
import type { ChatMessage, CompleteFn } from "./client";
import { parseModelOutput } from "./extract";
import { SYSTEM_PROMPT, TIMEZONE, userPrompt } from "./prompt";
import { stripPage } from "./strip";

/** Stands in for a page URL; events whose link falls back to it get no link. */
export const EMAIL_PLACEHOLDER_URL = "https://email.invalid/";

export const EMAIL_SYSTEM_PROMPT = SYSTEM_PROMPT.replace("from the text of a web page", "from an email (often a club or mailing-list announcement, sometimes forwarded)").concat(`
Email rules:
- Resolve relative dates ("this Friday", "tomorrow", "next week") against the date the email was SENT, shown at the top. For a forwarded email, use the original message's sent date.
- Only events the email announces or invites people to. Skip events mentioned only as already past, and skip deadlines, office hours lists, and newsletters' "save the date" items that have no date.
- Ignore signatures, unsubscribe footers, and quoted earlier replies.
- url: a link the email gives for that event's details. Otherwise null.`);

export async function extractFromEmail(args: { html: string; sentAt: number; complete: CompleteFn; timeZone?: string }): Promise<{ events: RawEvent[] } | { error: string }> {
  const { html, sentAt, complete, timeZone = TIMEZONE } = args;
  const messages: ChatMessage[] = [
    { role: "system", content: EMAIL_SYSTEM_PROMPT },
    { role: "user", content: userPrompt(stripPage(html, EMAIL_PLACEHOLDER_URL, timeZone), new Date(sentAt), timeZone).replace("<page>", "<email>").replace("</page>", "</email>") },
  ];
  let reason = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    let content: string;
    try {
      content = await complete(messages);
    } catch (err) {
      reason = (err as Error).message;
      continue;
    }
    const parsed = parseModelOutput(content, EMAIL_PLACEHOLDER_URL, timeZone);
    if ("events" in parsed) return { events: parsed.events };
    reason = parsed.errors.slice(0, 10).join("; ");
    messages.push({ role: "assistant", content }, { role: "user", content: `That JSON was invalid: ${reason}. Return the corrected JSON only.` });
  }
  return { error: reason || "model returned nothing usable" };
}

/** The event's own link, or undefined when the model fell back to the placeholder. */
export const emailEventUrl = (raw: Pick<RawEvent, "url">) => (raw.url.startsWith(EMAIL_PLACEHOLDER_URL) || !/^https?:\/\//i.test(raw.url) ? undefined : raw.url);
