import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    listings: [],
    savedAt: null,
    status: "Server-side saved listings are local-only. Browser localStorage remains available.",
  });
}

export async function POST() {
  return NextResponse.json({
    listings: [],
    savedAt: new Date().toISOString(),
    status: "Saved in browser localStorage for this deployed session.",
  });
}

export async function DELETE() {
  return NextResponse.json({
    listings: [],
    savedAt: null,
    status: "Saved listings cleared.",
  });
}
