import { NextResponse } from "next/server";
import serverModule from "../../../server.js";

const { searchVehicles } = serverModule as {
  searchVehicles: (params: URLSearchParams) => Promise<unknown>;
};

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  try {
    return NextResponse.json(await searchVehicles(searchParams));
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Vehicle search failed.",
      count: 0,
      listings: [],
      sourceResults: [],
      note: "Marketplace sites sometimes block automated fetches. Open the source search and paste listings into the import box.",
    });
  }
}
