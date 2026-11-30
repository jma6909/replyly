import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { appUrl, stripe } from "@/lib/stripe";

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  }
  if (user.is_paid) {
    return NextResponse.json({ url: `${appUrl(req)}/dashboard` });
  }

  try {
    const key = (process.env.STRIPE_SECRET_KEY || "").trim();
    const price = (process.env.STRIPE_PRICE_ID || "").trim();

    if (!price) {
      return NextResponse.json({ error: "STRIPE_PRICE_ID is not set in Vercel." }, { status: 500 });
    }
    if (process.env.VERCEL_ENV === "production" && !/^(sk|rk)_live_/.test(key)) {
      return NextResponse.json(
        { error: "STRIPE_SECRET_KEY in Vercel is not a live key (it must start with sk_live_ or rk_live_)." },
        { status: 500 }
      );
    }

    const base = appUrl(req);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer_email: user.email,
      client_reference_id: String(user.id),
      metadata: { user_id: String(user.id) },
      line_items: [{ price, quantity: 1 }],
      success_url: `${base}/api/stripe/confirm?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/dashboard?canceled=1`,
    });

    if (process.env.VERCEL_ENV === "production" && !session.livemode) {
      return NextResponse.json({ error: "Stripe returned a test-mode checkout. Check production credentials." }, { status: 500 });
    }
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error(err);
    const msg = err instanceof Error ? err.message : "";
    return NextResponse.json({ error: `Could not start checkout. ${msg}` }, { status: 500 });
  }
}
