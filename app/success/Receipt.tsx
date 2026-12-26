"use client";
import { useEffect } from "react";
import { track } from "@/lib/events";
export default function Receipt({
  id,
  amount,
  subscription,
}: {
  id: string;
  amount: number;
  subscription: boolean;
}) {
  useEffect(() => {
    track(
      "credits_received",
      { kind: subscription ? "subscription" : "pack" },
      id,
    );
  }, [id, subscription]);
  return (
    <p>
      {subscription ? "Monthly subscription" : "One-time purchase"} · {amount}{" "}
      credits added
    </p>
  );
}
