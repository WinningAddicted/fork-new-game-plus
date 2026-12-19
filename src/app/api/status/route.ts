import { connection } from "next/server";
import { aiConfig } from "@/lib/server/config";
import { defaultStore } from "@/lib/server/rateLimit";

/** Reports whether a key is present, never the key. Presence does not prove the key works. */
export async function GET() {
  await connection();
  const { apiKey, generatorModel, judgeModel } = aiConfig();
  return Response.json({ aiConfigured: apiKey !== null, generatorModel, judgeModel, sharedRateLimit: defaultStore().shared }, { headers: { "cache-control": "no-store" } });
}
