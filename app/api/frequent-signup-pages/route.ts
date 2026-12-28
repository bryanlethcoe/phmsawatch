import { NextResponse } from "next/server";
import { withErrors } from "@/lib/api";
import { FREQUENT_SIGNUP_REVALIDATE_SECONDS, getFrequentSignupPages } from "@/lib/frequent-signup-pages";

export const revalidate = 86400;

export async function GET() {
  return withErrors("api/frequent-signup-pages", async () => {
    const pages = await getFrequentSignupPages();
    return NextResponse.json(pages, {
      status: 200,
      headers: {
        "cache-control": `public, s-maxage=${FREQUENT_SIGNUP_REVALIDATE_SECONDS}, stale-while-revalidate=3600`,
      },
    });
  });
}
