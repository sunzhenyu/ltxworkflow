import {
  verifyModeration,
  transaction,
  validateDebit,
  debitBody,
} from "./creem-contract";
import { api, check, db, safeId, store, insufficient, balance } from "./creem";
import {
  submitI2V,
  rejected,
  FalRejectError,
  isRejected,
  getStatusByUrl,
  getResultByUrl,
  type SubmitI2VParams,
} from "./fal";
import { pancake, waffoOnline, waffoWallet } from "./waffo";
import { creemOnline, online, reviewAllowed } from "./service";
import { digest, reviewed } from "./stills";

const FATAL_POLL_STATUSES = new Set([400, 402, 403, 404, 422]);
function isCreemAuthorized(owner: string) {
  return typeof creemOnline === "function"
    ? creemOnline(owner)
    : online() && reviewAllowed(owner);
}
function isConfirmedReject(err: unknown): err is Error {
  return err === rejected || (typeof isRejected === "function" && isRejected(err));
}

type Job = {
  id: string;
  wallet_account: string;
  waffo_owner?: string;
  sift?: { requestId: string; action: string };
  waffo_store?: string;
  wallet_owner: string;
  wallet_store: string;
  phase: string;
  moderation_id: string;
  debit_id: string;
  quote: number;
  fal_request_id: string;
  fal_status_url: string;
  fal_response_url: string;
  created_at: string;
};
async function move(job: Job, phase: string, patch: object = {}) {
  const { data, error } = await db
    .from("generations")
    .update({ ...patch, phase })
    .eq("id", job.id)
    .eq("phase", job.phase)
    .select("*")
    .single();
  check(!error && data);
  return data;
}
function fail(job: Job, message: string, extra: object = {}) {
  // Zero also excludes these jobs from the legacy refund trigger.
  return move(job, "failed", {
    status: "failed",
    credits_charged: 0,
    error_message: message,
    completed_at: new Date().toISOString(),
    ...extra,
  });
}
async function charge(job: Job, reverse: boolean) {
  const { data, error } = await db.rpc("waffo_charge", {
    p_job: job.id,
    p_owner: job.waffo_owner,
    p_store: job.waffo_store,
    p_reverse: reverse,
  });
  check(!error);
  return data === true;
}
async function reverse(job: Job) {
  if (job.waffo_owner) {
    check(await charge(job, true));
    return {
      ...job,
      phase: "failed",
      status: "failed",
      credits_charged: 0,
      error_message:
        "Generation failed. Debit reversed subject to order refunds.",
    };
  }
  if (job.phase !== "reversing") job = await move(job, "reversing");
  check(job.wallet_store === store && safeId(job.debit_id, "cct_"));
  const tx = await api(
    "customer-credits/accounts/" + job.wallet_account + "/reverse",
    { transaction_id: job.debit_id },
  );
  transaction(store, job, tx, "credit");
  check(tx.reversal_of === job.debit_id);
  return fail(job, "Generation failed. Creem reversed the debit.", {
    reversal_id: tx.id,
  });
}
export async function start(
  id: string,
  user: { email: string; id: string },
  account: string,
  params: SubmitI2VParams,
  cost: number,
  useW = false,
) {
  const c = useW ? pancake() : null;
  if (useW) check(c?.mode === "prod" && waffoOnline(user.id));
  const input = digest(JSON.stringify(params));
  const { data: job, error } = await db
    .from("generations")
    .insert({
      id,
      user_id: user.email,
      ...(c
        ? { waffo_owner: user.id, waffo_store: c.store }
        : {
            wallet_owner: user.id,
            wallet_store: store,
            wallet_account: account,
          }),
      phase: "screening",
      input_digest: input,
      quote: cost,
      mode: "i2v",
      model: params.model,
      resolution: params.resolution,
      duration_seconds: params.durationSeconds,
      status: "pending",
      credits_charged: 0,
    })
    .select("*")
    .single();
  if (error || !job) {
    const { data } = await db
      .from("generations")
      .select("id,status,input_digest")
      .eq("id", id)
      .eq(useW ? "waffo_owner" : "wallet_owner", user.id)
      .maybeSingle();
    if (data?.input_digest === input)
      return Response.json({ id, status: data.status });
    return Response.json(
      { error: "Check existing jobs before retrying." },
      { status: 409 },
    );
  }
  if (c) {
    let sift;
    try {
      if (((await waffoWallet(user.id))?.available ?? 0) < cost)
        throw insufficient;
      sift = await c.client.contentSafety.scanPrompt({ prompt: params.prompt });
      check(sift.action === "allow" && safeId(sift.requestId, "REQ_"));
    } catch (err) {
      const blocked = !!sift && sift.action !== "allow";
      await fail(
        job,
        blocked
          ? "Prompt blocked by content safety screening."
          : "Screening unavailable or request blocked.",
        { sift },
      );
      return Response.json(
        {
          error:
            err === insufficient
              ? "Insufficient credits"
              : blocked
                ? "Your prompt did not pass content safety screening. No credits were deducted."
                : "Content safety screening is temporarily unavailable. No credits were deducted. Please try again shortly.",
        },
        { status: err === insufficient ? 402 : 403 },
      );
    }
    const ready = await move(job, "debiting", {
      sift,
      moderation_id: sift.requestId,
      prompt: params.prompt,
    });
    if (!waffoOnline(user.id) || !(await charge(ready, false))) {
      await fail(ready, "Wallet unavailable.");
      return Response.json(
        { error: "Wallet unavailable or insufficient credits." },
        { status: 402 },
      );
    }
    return submit(
      { ...ready, phase: "submitting", credits_charged: cost },
      params,
      user,
      cost,
    );
  }
  const external_id = "user_" + user.id + ":gen_" + id;
  // A dual-provider deployment must screen every prompt. Creem still owns
  // its own moderation ID and wallet transactions. Persist the second verdict
  // so a subsequent configuration change cannot skip output review.
  const dual =
    process.env.WAFFO_MODE === "prod" &&
    (process.env.WAFFO_PROD_GENERATION === "enabled" ||
      process.env.WAFFO_PROD_SALES === "enabled");
  let sift, mod;
  try {
    if ((await balance(account)) < cost) throw insufficient;
    if (dual) {
      const safety = pancake();
      check(safety?.mode === "prod");
      sift = await safety.client.contentSafety.scanPrompt({
        prompt: params.prompt,
      });
      check(sift.action === "allow" && safeId(sift.requestId, "REQ_"));
    }
    mod = await api("moderation/prompt", {
      prompt: params.prompt,
      external_id,
    });
    verifyModeration(mod, params.prompt, external_id, store);
  } catch (err) {
    await fail(job, "Request blocked before debit.", sift ? { sift } : {});
    return Response.json(
      {
        error:
          err === insufficient
            ? "Insufficient credits"
            : "Screening unavailable or content blocked.",
      },
      { status: err === insufficient ? 402 : 403 },
    );
  }
  const { data: active, error: holdError } = await db
    .from("creem_bindings")
    .select("held")
    .eq("owner", user.id)
    .eq("account", account)
    .eq("store", store)
    .single();
  if (holdError || active?.held !== false || !isCreemAuthorized(user.id)) {
    await fail(job, "Wallet unavailable.", sift ? { sift } : {});
    return Response.json({ error: "Wallet unavailable." }, { status: 403 });
  }
  const authorized = await move(job, "debiting", {
    ...(sift ? { sift } : {}),
    moderation_id: mod.id,
    prompt: params.prompt,
  });
  let tx;
  try {
    if (!isCreemAuthorized(user.id)) {
      await fail(authorized, "Verification window closed.");
      return Response.json(
        { error: "Verification window closed." },
        { status: 403 },
      );
    }
    tx = await api(
      "customer-credits/accounts/" + account + "/debit",
      debitBody(id, cost, mod.id),
    );
    validateDebit(store, authorized, tx);
  } catch (err) {
    if (err !== insufficient) throw err;
    await fail(authorized, "Insufficient credits.");
    return Response.json({ error: "Insufficient credits" }, { status: 402 });
  }
  const charged = await move(authorized, "submitting", {
    debit_id: tx.id,
    credits_charged: cost,
  });
  return submit(charged, params, user, cost);
}
async function submit(
  charged: Job,
  params: SubmitI2VParams,
  user: { id: string },
  cost: number,
) {
  const id = charged.id;
  let submitted;
  try {
    if (
      !(await reviewed(params.imageUrl).catch(() => false)) ||
      (charged.waffo_owner
        ? !waffoOnline(user.id)
        : !isCreemAuthorized(user.id))
    )
      throw rejected;
    submitted = await submitI2V(params);
  } catch (err) {
    if (!isConfirmedReject(err)) throw err;
    await reverse(charged);
    const isTyped =
      typeof FalRejectError === "function" && err instanceof FalRejectError;
    return Response.json(
      {
        error: isTyped
          ? err.userMessage
          : "Generation rejected. Your credits have been refunded in full.",
        reversed: true,
      },
      { status: isTyped ? err.httpStatus : 422 },
    );
  }
  const queueRecord = {
    status: "running",
    fal_request_id: submitted.requestId,
    fal_status_url: submitted.statusUrl,
    fal_response_url: submitted.responseUrl,
  };
  try {
    await move(charged, "queued", queueRecord);
  } catch {
    // Retry only the guarded database transition, never the provider request.
    try {
      await move(charged, "queued", queueRecord);
    } catch {
      console.error(
        "[queue] check job and provider reference",
        id,
        submitted.requestId,
      );
      throw Error("Queue persistence uncertain");
    }
  }
  return Response.json({ id, status: "running", creditsCharged: cost });
}

// Safe from browser polls and a scheduled sweep. Never submit or debit on recovery.
export async function reconcile(job: Job) {
  if (job.waffo_owner) {
    const c = pancake();
    check(c?.mode === "prod" && c.store === job.waffo_store);
  } else check(job.wallet_store === store);
  if (job.phase === "reversing") return reverse(job);
  const stale = Date.now() - Date.parse(job.created_at) > 15 * 60_000;
  if (stale && job.phase === "screening")
    return fail(job, "Screening interrupted.");
  if (stale && job.phase === "debiting") {
    if (job.waffo_owner) return fail(job, "Debit interrupted.");
    const list = await api(
      "customer-credits/transactions?reference=" +
        encodeURIComponent("gen:" + job.id),
    );
    check(list.data?.length === 1 && !list.has_more);
    const tx = list.data[0];
    validateDebit(store, job, tx);
    return reverse(
      await move(job, "reversing", {
        debit_id: tx.id,
        credits_charged: job.quote,
      }),
    );
  }
  if (job.phase !== "queued") return job;
  const manualOutputReview =
    (job.waffo_owner || job.sift) &&
    pancake()?.get?.("OUTPUT_REVIEW") === "manual";
  if (manualOutputReview) {
    // Once queued for a reviewer, poll only the protected decision record.
    const { data, error } = await db
      .from("waffo_outputs")
      .select("decision,url")
      .eq("job", job.id)
      .maybeSingle();
    check(!error);
    if (data) {
      if (data.decision === "block") return reverse(job);
      if (data.decision !== "allow") return job;
      return complete(job, new URL(data.url));
    }
  }
  const status = await getStatusByUrl(job.fal_status_url);
  if (status.kind !== "ok")
    return FATAL_POLL_STATUSES.has(status.httpStatus) ? reverse(job) : job;
  if (status.status.request_id !== job.fal_request_id) return job;
  if (status.status.status === "ERROR") return reverse(job);
  if (status.status.status !== "COMPLETED") return job;
  // fal also reports failed jobs as COMPLETED with a non-empty error.
  if (typeof status.status.error === "string" && status.status.error.trim())
    return reverse(job);
  if (status.status.error != null) return job;
  const result = await getResultByUrl(job.fal_response_url);
  if (result.kind !== "ok")
    return FATAL_POLL_STATUSES.has(result.httpStatus) ? reverse(job) : job;
  const url = new URL(result.result.video?.url || "");
  check(
    url.protocol === "https:" &&
      (url.hostname === "fal.media" || url.hostname.endsWith(".fal.media")),
  );
  if (manualOutputReview) {
    const result = await db
      .from("waffo_outputs")
      .upsert(
        { job: job.id, url: url.href },
        { onConflict: "job", ignoreDuplicates: true },
      );
    check(!result.error);
    return job;
  }
  return complete(job, url);
}
function complete(job: Job, url: URL) {
  check(
    url.protocol === "https:" &&
      (url.hostname === "fal.media" || url.hostname.endsWith(".fal.media")),
  );
  return move(job, "completed", {
    status: "completed",
    video_url: url.href,
    completed_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
  });
}
