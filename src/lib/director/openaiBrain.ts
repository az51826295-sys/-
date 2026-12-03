/**
 * **손님 OpenAI 열쇠로 부르는 판단자** (12-02). rookery-director(MCP)와 rookery-agent(PC 앱)가 **같이** 쓴다 —
 * 두 벌로 베끼면 한쪽만 고친다. 우리 서버를 거치지 않는다(BYOK).
 */
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { isPriced } from "../costs/pricing";
import type { AIProvider } from "../providers/types";

export function makeOpenAIBrain(model: string, apiKey?: string): AIProvider | null {
  const key = apiKey ?? process.env.OPENAI_API_KEY;
  if (!key) return null;
  if (!isPriced(model)) throw new Error(`no price table for judge ${model}`);
  const client = new OpenAI({ apiKey: key, maxRetries: 2, timeout: 180_000 });
  return {
    name: "openai", model,
    async generateStructuredOutput(p: { systemInstructions: string; input: string; images?: string[]; schema: never; schemaName: string; maxTokens?: number }) {
      const r = await client.responses.parse({
        model, instructions: p.systemInstructions,
        input: p.images?.length
          ? [{ role: "user" as const, content: [...p.images.map((b64) => ({ type: "input_image" as const, image_url: `data:image/png;base64,${b64}`, detail: "auto" as const })), { type: "input_text" as const, text: p.input }] }]
          : p.input,
        max_output_tokens: p.maxTokens ?? 16000,
        text: { format: zodTextFormat(p.schema, p.schemaName) },
      });
      if (r.status === "incomplete") throw new Error("judge output was truncated (MODEL_OUTPUT_TRUNCATED)");
      if (!r.output_parsed) throw new Error("could not parse judge output");
      return { output: r.output_parsed, model, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0 };
    },
  } as never;
}
