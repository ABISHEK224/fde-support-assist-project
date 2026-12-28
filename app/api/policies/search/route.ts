import { chatCompletion } from "@/lib/ai";
import { Policy } from "@/lib/policies";
import { rankPolicies } from "@/lib/rank-policies";
import { createSrClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const body = await request.json();

  const supabaseClient = await createSrClient();

  const {
    data: { user },
    error: authError,
  } = await supabaseClient.auth.getUser();

  if (!user || authError) {
    return NextResponse.json(
      {
        message: "Unauthorized",
      },
      {
        status: 401,
        statusText: "Unauthorized",
      },
    );
  }

  if (typeof body.question !== "string" || !body.question.trim()) {
    return NextResponse.json({
      status: 400,
      message: "Expected a string field for question",
    });
  }

  if (body.question.length > 2000) {
    return NextResponse.json({
      status: 400,
      message:
        "The question can be atmost 2000 characters long . Please try again. ",
    });
  }

  const result = await rankPolicies(supabaseClient, body.question);

  if (!result.ok) {
    if (result.stage === "fetch") {
      return new Response(`Error fetching policies: ${result.message}`, {
        status: 500,
      });
    }
    return NextResponse.json(
      {
        error:
          "The answer service is temporarily unavailable. Please try again.",
      },
      { status: 502 },
    );
  }

  const rankedPolicies = result.ranked;

  const minimumSimilarity = 0.36;

  if (!rankedPolicies.length) {
    return NextResponse.json(
      { error: "No policies with valid embeddings were found" },
      { status: 404 },
    );
  }

  if (rankedPolicies[0].similarity < minimumSimilarity) {
    return NextResponse.json({
      answer:
        "I couldn't find an answer in the store policies. Please ask a support agent to review this question.",
      source: null,
    });
  }

  const bestMatch = {
    id: rankedPolicies[0].id,
    title: rankedPolicies[0].title,
    passages: rankedPolicies[0].passages,
    suggestedReply: rankedPolicies[0].suggestedReply,
  };

  const chatData = await chatCompletion(
    body.question,
    bestMatch as unknown as Policy,
  );

  if (!chatData) {
    return NextResponse.json(
      { error: "The AI did not return an answer. Please try again." },
      { status: 502 },
    );
  }

  return NextResponse.json({
    answer: chatData,
    source: bestMatch,
  });
}
