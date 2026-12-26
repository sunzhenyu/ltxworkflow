import { waffoWallet } from "@/lib/waffo";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { billingReady } from "@/lib/service";
import { available } from "@/lib/creem";
import { getBalance, WELCOME_CREDITS } from "@/lib/credits";

// GET /api/credits/balance — returns the current user's credit balance.
// Read only.
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json(
      {
        error: "Unauthorized",
        balance: 0,
        signedIn: false,
        welcomeAmount: WELCOME_CREDITS,
      },
      { status: 401 },
    );
  }

  try {
    const balance = await getBalance(session.user.email).catch(() => null);
    return NextResponse.json({
      balance,
      waffo: await waffoWallet(
        session.user.billingVerified ? session.user.id : undefined,
      ).catch(() => null),
      paidBalance:
        billingReady() && session.user.billingVerified
          ? await available(session).catch(() => null)
          : null,
      signedIn: true,
      welcomeAmount: WELCOME_CREDITS,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch balance", balance: 0 },
      { status: 500 },
    );
  }
}
