import type { SupabaseClient } from "@supabase/supabase-js";
import { cosineSimilarity, createEmbedding, parseEmbedding } from "@/lib/ai";
import type { Policy } from "@/lib/policies";

export type RankedPolicy = Policy & { similarity: number };

export type RankResult =
  | { ok: true; ranked: RankedPolicy[] }
  | { ok: false; stage: "fetch" | "embed"; message: string };

/** Fetches all policy passages and returns them sorted by similarity to the question (best first). */
export async function rankPolicies(
  supabase: SupabaseClient,
  question: string,
): Promise<RankResult> {
  const { data, error } = await supabase
    .from("policy_passages")
    .select("id, title, passages, suggested_reply, embedding")
    .order("title");

  if (error) {
    return { ok: false, stage: "fetch", message: error.message };
  }

  let questionEmbedding: number[];
  try {
    questionEmbedding = await createEmbedding(question);
  } catch (err) {
    console.error("Question embedding failed:", err);
    return { ok: false, stage: "embed", message: "Embedding failed" };
  }

  const ranked = (data ?? [])
    .flatMap((policy) => {
      const policyEmbedding = parseEmbedding(policy.embedding);
      if (!policyEmbedding) return [];

      return {
        id: policy.id,
        title: policy.title,
        passages: policy.passages,
        suggestedReply: policy.suggested_reply,
        similarity: cosineSimilarity(policyEmbedding, questionEmbedding),
      };
    })
    .sort((a, b) => b.similarity - a.similarity);

  return { ok: true, ranked };
}
