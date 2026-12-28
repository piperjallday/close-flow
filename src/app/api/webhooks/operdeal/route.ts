import { NextRequest, NextResponse } from "next/server";
import {
  extractCardsFromWebhookPayload,
  ingestOperDealCards,
} from "@/lib/operdealSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-operdeal-secret",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      endpoint: "OperReach <- OperDeal Live Deal & Milestone Sync Webhook",
      requires: "Active paid subscriptions to both OperReach and OperDeal",
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { cards, deletedDealIds } = extractCardsFromWebhookPayload(body);

    if (cards.length === 0 && deletedDealIds.length === 0) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: "No actionable deal cards in payload" },
        { headers: CORS_HEADERS }
      );
    }

    const result = await ingestOperDealCards({
      cards,
      deletedDealIds,
    });

    if (result.processed === 0 && result.unauthorizedSkipped > 0) {
      return NextResponse.json(
        {
          ok: false,
          code: "BOTH_APPS_SUBSCRIPTION_REQUIRED",
          error:
            result.unauthorizedReason ||
            "Active paid subscriptions to both OperReach and OperDeal are required to sync deal cards.",
        },
        { status: 403, headers: CORS_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        ...result,
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Webhook sync failed" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}