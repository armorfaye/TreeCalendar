import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation } from "./_generated/server";
import { modelConfigured, modelFromEnv } from "./adapters/llm/adapter";
import { ASK_JSON_SCHEMA, MAX_ASK_LENGTH, askSystemPrompt, parseAskOutput, rulesAsk, type AskFilter } from "./lib/ask";
import { hitRateLimit } from "./lib/me";

const HOUR = 3_600_000;
export const ASKS_PER_HOUR = 60;

export const consume = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await hitRateLimit(ctx, userId, "ask", ASKS_PER_HOUR, HOUR, "You've asked a lot this hour. Try the filters instead.");
    return null;
  },
});

/**
 * "free food tonight near Gates" -> { when: "tonight", freeFood: true, search: "Gates" }.
 * The app shows the filter as chips and runs events.feed with it, so a wrong guess is one tap to fix.
 */
export const parse = action({
  args: { text: v.string() },
  handler: async (ctx, { text }): Promise<AskFilter & { by: "model" | "rules" }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError({ code: "signed_out", message: "Sign in with your Stanford account first" });
    const question = text.trim().slice(0, MAX_ASK_LENGTH);
    const rules = rulesAsk(question);
    if (!question || !modelConfigured()) return { ...rules, by: "rules" };
    await ctx.runMutation(internal.ask.consume, { userId });
    try {
      const complete = modelFromEnv({ jsonSchema: ASK_JSON_SCHEMA, schemaName: "event_filter", maxCompletionTokens: 600, timeoutMs: 8000 });
      const content = await complete([
        { role: "system", content: askSystemPrompt(new Date()) },
        { role: "user", content: question },
      ]);
      return { ...parseAskOutput(content, rules), by: "model" };
    } catch (err) {
      console.warn(`ask model failed, using rules: ${err instanceof Error ? err.message : err}`);
      return { ...rules, by: "rules" };
    }
  },
});
