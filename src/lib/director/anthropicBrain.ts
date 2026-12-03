/**
 * **손님 Anthropic 열쇠로 부르는 판단자** (12-03, "다 넣어" — 다른 AI 열쇠). openaiBrain 과 같은 모양.
 * OpenAI 열쇠 없이 Anthropic 열쇠만 넣은 손님도 계획·판단·판정을 돌릴 수 있게. 우리 서버를 거치지 않는다(BYOK).
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { isPriced } from "../costs/pricing";
import type { AIProvider } from "../providers/types";

export function makeAnthropicBrain(model: string, apiKey?: string): AIProvider | null {
  const key = apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  if (!isPriced(model)) throw new Error(`no price table for judge ${model}`);
  const client = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 180_000 });
  return {
    name: "anthropic", model,
    async generateStructuredOutput(p: { systemInstructions: string; input: string; images?: string[]; schema: never; schemaName: string; maxTokens?: number }) {
      const r = await client.messages.stream({
        model, max_tokens: p.maxTokens ?? 16000, system: p.systemInstructions,
        messages: [{ role: "user", content: p.images?.length
          ? [...p.images.map((b64) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data: b64 } })), { type: "text" as const, text: p.input }]
          : p.input }],
        output_config: { format: zodOutputFormat(p.schema) },
      } as never).finalMessage() as unknown as { stop_reason: string; parsed_output?: unknown; usage: { input_tokens: number; output_tokens: number } };
      if (r.stop_reason === "max_tokens") throw new Error("judge output was truncated (MODEL_OUTPUT_TRUNCATED)");
      if (r.stop_reason === "refusal") throw new Error("judge refused");
      if (!r.parsed_output) throw new Error("could not parse judge output");
      return { output: r.parsed_output, model, inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens };
    },
  } as never;
}
