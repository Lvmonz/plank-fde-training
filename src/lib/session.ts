import type {
  ChatMessage,
  Completion,
  Effort,
  ModelPrice,
  Provider,
  ProviderName,
  StreamEvents,
  StreamHandler,
  Usage,
} from "@/lib/providers";
import { WORKBOT_SYSTEM_PROMPT } from "@/lib/system-prompt";
import { getTools, type Tool } from "@/lib/tools";

export interface SessionOptions {
  provider: Provider;
  model?: string;
  systemPrompt?: string;
  tools?: readonly Tool[];
  effort?: Effort;
  temperature?: number;
  maxTokens?: number;
}

export interface TurnRecord {
  readonly provider: ProviderName;
  readonly model: string;
  readonly usage: Usage;
  readonly price?: ModelPrice;
}

export interface CostSummary {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly usd: number;
  readonly unpricedModels: readonly string[];
}

export interface SendResult {
  readonly text: string;
  readonly usage: Usage;
}

const TOKENS_PER_MILLION = 1_000_000;

function resolveEffectiveModel(provider: Provider, model?: string): string {
  let requested: string | undefined;
  if (model !== undefined) {
    requested = model.trim();
    if (!requested) {
      throw new Error("Model ID must be a non-empty string.");
    }
  } else {
    requested = provider.models[0]?.id;
    if (!requested) {
      throw new Error(
        `Provider "${provider.name}" has no default model configured.`,
      );
    }
  }

  return provider.resolveModel ? provider.resolveModel(requested) : requested;
}

export class Session {
  provider: Provider;
  model: string;
  systemPrompt: string;
  tools: readonly Tool[];
  readonly messages: ChatMessage[] = [];
  effort?: Effort;
  temperature?: number;
  maxTokens?: number;
  readonly turns: TurnRecord[] = [];

  constructor(options: SessionOptions) {
    this.provider = options.provider;
    this.model = resolveEffectiveModel(options.provider, options.model);
    this.systemPrompt = options.systemPrompt ?? WORKBOT_SYSTEM_PROMPT;
    this.tools = options.tools ?? getTools();
    this.effort = options.effort;
    this.temperature = options.temperature;
    this.maxTokens = options.maxTokens;
  }

  use(provider: Provider, model?: string): void {
    const effectiveModel = resolveEffectiveModel(provider, model);
    this.provider = provider;
    this.model = effectiveModel;
  }

  async send(
    text: string,
    eventsOrOnText?: StreamHandler,
  ): Promise<SendResult> {
    const activeProvider = this.provider;
    const activeModel = this.model;
    const userMessage: ChatMessage = { role: "user", content: text };
    const completion: Completion = {
      model: activeModel,
      system: this.systemPrompt,
      messages: [...this.messages, userMessage],
      ...(this.tools.length > 0 ? { tools: this.tools } : {}),
      ...(this.maxTokens !== undefined ? { maxTokens: this.maxTokens } : {}),
      ...(this.effort !== undefined ? { effort: this.effort } : {}),
      ...(this.temperature !== undefined
        ? { temperature: this.temperature }
        : {}),
    };

    const events: StreamEvents =
      typeof eventsOrOnText === "function"
        ? { text: eventsOrOnText }
        : (eventsOrOnText ?? {});

    let reply = "";
    const usage = await activeProvider.stream(completion, {
      text(delta) {
        reply += delta;
        events.text?.(delta);
      },
      tool(call) {
        events.tool?.(call);
      },
    });

    this.messages.push(userMessage, { role: "assistant", content: reply });
    this.record(activeModel, usage, activeProvider);

    return { text: reply, usage };
  }

  record(
    model: string,
    usage: Usage,
    provider: Provider = this.provider,
  ): void {
    const price = provider.models.find((entry) => entry.id === model)?.price;

    this.turns.push({
      provider: provider.name,
      model,
      usage: {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      },
      ...(price ? { price: { input: price.input, output: price.output } } : {}),
    });
  }

  cost(): CostSummary {
    let inputTokens = 0;
    let outputTokens = 0;
    let usd = 0;
    const unpriced = new Set<string>();

    for (const turn of this.turns) {
      inputTokens += turn.usage.inputTokens;
      outputTokens += turn.usage.outputTokens;

      if (turn.price) {
        usd +=
          (turn.usage.inputTokens * turn.price.input +
            turn.usage.outputTokens * turn.price.output) /
          TOKENS_PER_MILLION;
      } else {
        unpriced.add(turn.model);
      }
    }

    return {
      inputTokens,
      outputTokens,
      usd,
      unpricedModels: Array.from(unpriced),
    };
  }
}
