import { readTranscribeInput, voiceResponse } from "@/features/voice/http";
import { transcribeRecording } from "@/features/voice/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return voiceResponse(async () => transcribeRecording(await readTranscribeInput(request)));
}
