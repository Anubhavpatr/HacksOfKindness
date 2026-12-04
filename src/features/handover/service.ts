import "server-only";
import { extractDemoHandover } from "./demo";
import { HandoverError } from "./errors";
import { extractLiveHandover, getHandoverConfig } from "./provider";
import { structureRequestSchema, type HandoverMode, type Isbar } from "./validation";

export async function structureHandover(
  input: unknown,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ handover: Isbar; mode: HandoverMode }> {
  const parsed = structureRequestSchema.safeParse(input);
  if (!parsed.success) throw new HandoverError("invalid_input");
  const config = getHandoverConfig(env);
  if (config.mode === "demo") {
    return { handover: extractDemoHandover(parsed.data.rawHandover), mode: "demo" };
  }
  return { handover: await extractLiveHandover(parsed.data, config, fetchImpl), mode: "ai" };
}
