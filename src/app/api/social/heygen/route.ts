import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  buildMultiSceneVideoAgentPrompt,
  extractSpokenDialogueFromPrompt,
  buildTemplateScript,
  canGenerateVerifiedClientVideo,
  type VideoAspectRatio,
  type VideoLanguage,
  type VideoTemplateId,
  type VideoTemplateVariables,
} from "@/lib/heygenTemplates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEYGEN_BASE = "https://api.heygen.com/v3";

const US_STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
  MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  DC: "Washington D.C.",
};

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

function cleanScriptForSpeech(raw: string): string {
  const dialogueOnly = extractSpokenDialogueFromPrompt(raw);
  const withoutUrlsAndTags = dialogueOnly
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/#[A-Za-z0-9_]+/g, "")
    .replace(/Marketed by[^\n]+/gi, "")
    .replace(/Listing courtesy of[^.\n]+\.?/gi, "")
    .replace(/,\s*([A-Z]{2})\b/g, (m, code) => (US_STATE_NAMES[code] ? `, ${US_STATE_NAMES[code]}` : m))
    .replace(/[•|]/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  if (withoutUrlsAndTags.length < 12) {
    return "Reach out anytime if you are thinking about buying, selling, or checking your home's updated value in today's market.";
  }

  const MAX_SPEECH_CHARS = 2200;
  if (withoutUrlsAndTags.length <= MAX_SPEECH_CHARS) {
    return withoutUrlsAndTags;
  }

  // Trim cleanly at the last complete sentence before MAX_SPEECH_CHARS so voice never cuts out mid-sentence
  const clipped = withoutUrlsAndTags.slice(0, MAX_SPEECH_CHARS);
  const lastPeriod = Math.max(
    clipped.lastIndexOf(". "),
    clipped.lastIndexOf("! "),
    clipped.lastIndexOf("? ")
  );
  return lastPeriod > 400 ? clipped.slice(0, lastPeriod + 1).trim() : clipped.trim();
}
async function fetchAllPrivateHeyGenLooks(apiKey: string): Promise<
  Array<{ id: string; name: string; previewUrl: string; type: string }>
> {
  const headers = { "x-api-key": apiKey };
  const collected: Array<{ id: string; name: string; previewUrl: string; type: string }> = [];
  const seen = new Set<string>();

  const pushLook = (raw: any, fallbackType: string) => {
    const id = String(raw?.id || raw?.avatar_id || raw?.talking_photo_id || "").trim();
    if (!id || seen.has(id)) return;
    const st = String(raw?.status || "completed").toLowerCase();
    if (st && st !== "completed" && st !== "active" && st !== "ready") return;
    seen.add(id);
    collected.push({
      id,
      name: String(
        raw?.name ||
          raw?.look_name ||
          raw?.avatar_name ||
          raw?.talking_photo_name ||
          raw?.title ||
          `Look ${collected.length + 1}`
      ).trim(),
      previewUrl: String(
        raw?.preview_image_url ||
          raw?.image_url ||
          raw?.thumbnail_url ||
          raw?.preview_url ||
          ""
      ).trim(),
      type: String(raw?.avatar_type || raw?.type || fallbackType || "photo_avatar").toLowerCase(),
    });
  };

  const extractList = (j: any): any[] => {
    if (Array.isArray(j?.data)) return j.data;
    if (Array.isArray(j?.data?.looks)) return j.data.looks;
    if (Array.isArray(j?.data?.items)) return j.data.items;
    if (Array.isArray(j?.data?.avatar_list)) return j.data.avatar_list;
    if (Array.isArray(j?.data?.avatars)) return j.data.avatars;
    if (Array.isArray(j?.data?.avatar_group_list)) return j.data.avatar_group_list;
    return [];
  };

  // 1. HeyGen v3 Photo Avatar Looks (exact enum: avatar_type=photo_avatar) + all private looks
  const v3Urls = [
    `${HEYGEN_BASE}/avatars/looks?avatar_type=photo_avatar&ownership=private&limit=50`,
    `${HEYGEN_BASE}/avatars/looks?ownership=private&limit=50`,
  ];
  for (const u of v3Urls) {
    try {
      const r = await fetch(u, { headers, cache: "no-store" });
      if (!r.ok) continue;
      const j = await r.json().catch(() => ({}));
      const items = extractList(j);
      for (const item of items) {
        pushLook(item, u.includes("photo_avatar") ? "photo_avatar" : "look");
      }
    } catch {}
  }

  // 2. HeyGen v3 Private Avatar Groups -> fetch looks inside each group
  try {
    const gRes = await fetch(`${HEYGEN_BASE}/avatars?ownership=private&limit=50`, {
      headers,
      cache: "no-store",
    });
    if (gRes.ok) {
      const gJson = await gRes.json().catch(() => ({}));
      const groups = extractList(gJson);
      for (const g of groups.slice(0, 10)) {
        const gid = String(g?.id || "").trim();
        if (!gid) continue;
        const lRes = await fetch(
          `${HEYGEN_BASE}/avatars/looks?group_id=${encodeURIComponent(gid)}&limit=50`,
          { headers, cache: "no-store" }
        ).catch(() => null);
        if (lRes?.ok) {
          const lJson = await lRes.json().catch(() => ({}));
          for (const item of extractList(lJson)) {
            pushLook(item, "photo_avatar");
          }
        }
      }
    }
  } catch {}

  return collected;
}
async function resolveDigitalTwinAndVoice(
  apiKey: string,
  language: VideoLanguage,
  preferredAvatarId?: string,
  preferredVoiceId?: string,
  explicitLookChoice?: string
): Promise<{
  avatarId: string | null;
  voiceId: string | null;
  hasDigitalTwin: boolean;
}> {
  const headers = { "x-api-key": apiKey };
  let avatarId: string | null = null;
  let voiceId: string | null = preferredVoiceId || null;
  let hasDigitalTwin = false;

  // If user chose "broll_only", omit avatar_id so HeyGen builds pure multi-scene B-roll + cloned voiceover (zero headshot!)
  if (explicitLookChoice === "broll_only") {
    avatarId = null;
    hasDigitalTwin = true;
  } else if (explicitLookChoice && explicitLookChoice !== "auto_rotate") {
    avatarId = explicitLookChoice;
    hasDigitalTwin = true;
  } else {
    // Auto-discover ALL private poses/looks and rotate across real poses (skipping tight "headshot" looks when other poses exist!)
    const allLooks = await fetchAllPrivateHeyGenLooks(apiKey);
    if (allLooks.length > 0) {
      // Strictly prefer polished vertical 9:16 Avatar Photo Looks over raw training clips (digital_twin) & square headshots
      const photoLooks = allLooks.filter(
        (l) =>
          l.type !== "digital_twin" &&
          !/training|consent|raw|webcam|best_frame_selection/i.test(`${l.name} ${l.previewUrl}`)
      );
      const verticalPhotoLooks = photoLooks.filter((l) => {
        const m = l.previewUrl.match(/\/(\d+)x(\d+)\./);
        if (!m) return true;
        return Number(m[2]) / Number(m[1]) >= 1.4; // True 9:16 / tall portrait framing (skips tight square headshots)
      });
      const bestPool =
        verticalPhotoLooks.length > 0
          ? verticalPhotoLooks
          : photoLooks.length > 0
          ? photoLooks
          : allLooks;
      const pickIdx = Math.floor(Date.now() / 1000) % bestPool.length;
      avatarId = bestPool[pickIdx].id;
      hasDigitalTwin = true;
    } else if (preferredAvatarId) {
      avatarId = preferredAvatarId;
      hasDigitalTwin = true;
    }
  }

  // 2. Discover private cloned voice first
  if (!voiceId) {
    try {
      const privRes = await fetch(
        `${HEYGEN_BASE}/models/audio/voices?type=private&limit=10`,
        { headers, cache: "no-store" }
      );
      if (privRes.ok) {
        const privJson = await privRes.json().catch(() => ({}));
        const privList = Array.isArray(privJson?.data)
          ? privJson.data
          : Array.isArray(privJson?.data?.voices)
          ? privJson.data.voices
          : [];
        const activeClone = privList.find(
          (v: any) =>
            v?.voice_id &&
            (!v.status || String(v.status).toUpperCase() === "ACTIVE")
        );
        if (activeClone?.voice_id) {
          voiceId = String(activeClone.voice_id);
        }
      }
    } catch {}
  }

  // 3. Fallback to active public voice matching language
  if (!voiceId) {
    try {
      const pubRes = await fetch(
        `${HEYGEN_BASE}/models/audio/voices?type=public&language=${language}&limit=15`,
        { headers, cache: "no-store" }
      );
      if (pubRes.ok) {
        const pubJson = await pubRes.json().catch(() => ({}));
        const pubList = Array.isArray(pubJson?.data)
          ? pubJson.data
          : Array.isArray(pubJson?.data?.voices)
          ? pubJson.data.voices
          : [];
        const activePublic = pubList.find(
          (v: any) =>
            v?.voice_id &&
            (!v.status || String(v.status).toUpperCase() === "ACTIVE")
        );
        if (activePublic?.voice_id) {
          voiceId = String(activePublic.voice_id);
        }
      }
    } catch {}
  }

  return { avatarId, voiceId, hasDigitalTwin };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Zero-cost Step 1 -> Step 2 Prompt-to-Spoken-Script generator (does not consume HeyGen credits)
    if (body?.action === "generate_script") {
      const lang: VideoLanguage = body?.language === "es" ? "es" : "en";
      const tplId: VideoTemplateId = body?.templateId || "prompt_market_update";
      const rawPrompt = String(body?.promptText || "").trim();
      const vars: VideoTemplateVariables = body?.variables || {};

      if (body?.tenantId) {
        try {
          const sb = getAdminSupabase();
          const { data: tRow } = await sb
            .from("tenants")
            .select("agent_name, brokerage, name, mainline_phone_number, twilio_phone_number")
            .eq("id", body.tenantId)
            .maybeSingle();
          if (tRow) {
            vars.agentName = vars.agentName || tRow.agent_name || "";
            vars.brokerageName = vars.brokerageName || tRow.brokerage || tRow.name || "";
            vars.agentPhone =
              vars.agentPhone || tRow.mainline_phone_number || tRow.twilio_phone_number || "";
          }
        } catch {}
      }

      const fallbackBuilt = buildTemplateScript(tplId, lang, {
        ...vars,
        customPrompt: rawPrompt,
        approvedScript: "",
      });

      let generatedScript = fallbackBuilt.script;
      const openAiKey = (process.env.OPENAI_API_KEY || "").trim();

      if (openAiKey && rawPrompt) {
        try {
          const targetSeconds = /15[- ]second/i.test(rawPrompt) ? "15 seconds (35-42 words)" : "22-25 seconds (52-65 words)";
          const langLabel = lang === "es" ? "Spanish" : "English";
          const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${openAiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "gpt-4o-mini",
              temperature: 0.55,
              messages: [
                {
                  role: "system",
                  content: `You write natural, friendly, zero-hype spoken camera scripts in ${langLabel} for real estate agents using HeyGen avatars. Convert the user's video prompt into ONLY the exact words the avatar will speak out loud (${targetSeconds}). Rules: 1) Output ONLY spoken sentences — NO scene labels, NO [B-roll] tags, NO hashtags, NO URLs, and NO quotation marks. 2) Weave in every real number, room feature, neighborhood, open-house time, or bio detail provided in the prompt. 3) If the prompt specifies an exact ending sentence (such as "reply to this message and I'll call you today"), end with that exact line.`,
                },
                {
                  role: "user",
                  content: `Agent: ${vars.agentName || "Local Agent"}${vars.brokerageName ? ` (${vars.brokerageName})` : ""}\nArea: ${vars.area || "Local Market"}\nSelected Listing: ${vars.address || "None"} ${vars.price ? `(${vars.price})` : ""}\n\nHeyGen Video Prompt:\n${rawPrompt}`,
                },
              ],
            }),
          });
          if (aiRes.ok) {
            const aiJson = await aiRes.json().catch(() => ({}));
            const candidate = String(aiJson?.choices?.[0]?.message?.content || "")
              .replace(/^["\u201C]+|["\u201D]+$/g, "")
              .trim();
            if (candidate.length >= 25) {
              generatedScript = candidate;
            }
          }
        } catch {}
      }

      const words = generatedScript.split(/\s+/).filter(Boolean).length;
      const estimatedSeconds = Math.max(10, Math.round(words / 2.5));
      return NextResponse.json({
        ok: true,
        script: generatedScript,
        hookText: fallbackBuilt.hookText,
        ctaText: fallbackBuilt.ctaText,
        wordCount: words,
        estimatedSeconds,
      });
    }

    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "HeyGen is not connected yet. Add HEYGEN_API_KEY in Vercel -> Settings -> Environment Variables and redeploy.",
        },
        { status: 400 }
      );
    }
    const {
      tenantId,
      leadId = null,
      templateId = "listing_just_listed",
      language = "en",
      aspectRatio = "9:16",
      variables = {},
      script = "",
      listingPhotos = [],
      title = "OperReach Multi-Scene Social Video",
      batchId = null,
      avatarLookId = "auto_rotate",
    } = body as {
      tenantId?: string;
      leadId?: string | null;
      templateId?: VideoTemplateId;
      language?: VideoLanguage;
      aspectRatio?: VideoAspectRatio;
      variables?: VideoTemplateVariables;
      script?: string;
      listingPhotos?: string[];
      title?: string;
      batchId?: string | null;
      avatarLookId?: string;
    };

    const lang: VideoLanguage = language === "es" ? "es" : "en";
    const ratio: VideoAspectRatio = aspectRatio === "16:9" ? "16:9" : "9:16";
    const resolvedTemplate: VideoTemplateId = templateId || "listing_just_listed";
    const supabase = getAdminSupabase();

    let tenant: any = null;
    if (tenantId) {
      const { data } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", tenantId)
        .maybeSingle();
      tenant = data;
    }

    // Cost guardrail 1: Verified-client gate for personalized videos
    const isClientVideo =
      resolvedTemplate === "signed_client_welcome" || Boolean(leadId);
    if (isClientVideo) {
      if (!leadId) {
        return NextResponse.json(
          { error: "Personalized videos require a verified, signed client record." },
          { status: 400 }
        );
      }
      const { data: lead } = await supabase
        .from("leads")
        .select("*")
        .eq("id", leadId)
        .maybeSingle();

      const gate = canGenerateVerifiedClientVideo(lead);
      if (!gate.allowed) {
        return NextResponse.json({ error: gate.reason }, { status: 403 });
      }
    }

    // Cost guardrail 2: Monthly video cap per workspace
    let monthlyUsed = 0;
    const rawTier = String(tenant?.plan_tier || "").toLowerCase();
    const subStat = String(tenant?.subscription_status || "").toLowerCase();
    const tierDefaultLimit =
      subStat === "trialing"
        ? 1
        : rawTier.includes("white") || rawTier.includes("enterprise") || rawTier.includes("broker")
        ? 25
        : rawTier.includes("pro") || rawTier.includes("team")
        ? 10
        : 3; // Solo ($79) defaults to 3 (~$12 max HeyGen cost) unless overridden
    const monthlyLimit = Number(tenant?.monthly_video_limit ?? tierDefaultLimit);
    if (tenant && !tenant.is_unlimited) {
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);

      const { count } = await supabase
        .from("social_video_jobs")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenant.id)
        .gte("created_at", monthStart.toISOString())
        .neq("status", "failed");

      monthlyUsed = count || 0;
      if (monthlyUsed >= monthlyLimit) {
        return NextResponse.json(
          {
            error: `Monthly video limit reached (${monthlyUsed}/${monthlyLimit}).`,
            code: "MONTHLY_VIDEO_LIMIT_REACHED",
          },
          { status: 402 }
        );
      }
    }

    // Enforce real listing photos for listing videos (Quality Rule: never invent fake rooms)
    const validPhotos = (Array.isArray(listingPhotos) ? listingPhotos : [])
      .map((u) => String(u || "").trim())
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, 12);

    if ((resolvedTemplate.startsWith("listing_") || resolvedTemplate === "prompt_listing_tour") && validPhotos.length === 0) {
      return NextResponse.json(
        {
          error:
            "Select a listing with uploaded property photos first. Listing videos require real listing photos as B-roll (no fake/invented rooms).",
        },
        { status: 400 }
      );
    }

    const mergedVars: VideoTemplateVariables = {
      agentName: tenant?.agent_name || "",
      brokerageName: tenant?.brokerage || tenant?.name || "",
      agentPhone: tenant?.mainline_phone_number || tenant?.twilio_phone_number || "",
      ...variables,
      photoCount: validPhotos.length,
    };

    const built = buildTemplateScript(resolvedTemplate, lang, mergedVars);
    const rawUserScript = String(script || "")
      .split("\n")
      .filter((line) => !/^https?:\/\//i.test(line.trim()) && !/^Marketed by /i.test(line.trim()))
      .join(" ")
      .trim();
    const explicitApproved = String(mergedVars.approvedScript || "").trim();
    const preferredRawScript = explicitApproved
      ? explicitApproved
      : resolvedTemplate === "custom_prompt"
      ? extractSpokenDialogueFromPrompt(String(mergedVars.customPrompt || rawUserScript || built.script))
      : built.script || extractSpokenDialogueFromPrompt(rawUserScript);
    const spokenScript = cleanScriptForSpeech(preferredRawScript);
    const resolvedTitle =
      title && title !== "OperReach Multi-Scene Social Video"
        ? title
        : built.title;

    const directorPrompt = buildMultiSceneVideoAgentPrompt({
      templateId: resolvedTemplate,
      language: lang,
      aspectRatio: ratio,
      spokenScript,
      hookText: built.hookText,
      ctaText: built.ctaText,
      vars: mergedVars,
    });

    const preferredAvatarId = String(
      tenant?.heygen_avatar_id ||
        tenant?.mainline_config?.heygen_avatar_id ||
        process.env.HEYGEN_AVATAR_ID ||
        ""
    ).trim();
    const preferredVoiceId = String(
      tenant?.heygen_voice_id ||
        tenant?.mainline_config?.heygen_voice_id ||
        process.env.HEYGEN_VOICE_ID ||
        ""
    ).trim();
    const brandKitId = String(
      tenant?.heygen_brand_kit_id ||
        tenant?.mainline_config?.heygen_brand_kit_id ||
        process.env.HEYGEN_BRAND_KIT_ID ||
        ""
    ).trim();

    const identity = await resolveDigitalTwinAndVoice(
      apiKey,
      lang,
      preferredAvatarId || undefined,
      preferredVoiceId || undefined,
      avatarLookId
    );

    const MAX_HEYGEN_IMAGE_BYTES = 30 * 1024 * 1024;
    const safePhotoUrls: string[] = [];

    for (const rawUrl of validPhotos) {
      try {
        const headRes = await fetch(rawUrl, { method: "HEAD" });
        const len = Number(headRes.headers.get("content-length") || 0);
        if (len > MAX_HEYGEN_IMAGE_BYTES) {
          if (rawUrl.includes("/storage/v1/object/public/")) {
            const transformed = `${rawUrl.replace(
              "/storage/v1/object/public/",
              "/storage/v1/render/image/public/"
            )}?width=1920&quality=82`;
            const tHead = await fetch(transformed, { method: "HEAD" }).catch(() => null);
            if (tHead?.ok) {
              safePhotoUrls.push(transformed);
              continue;
            }
          }
          // Skip >30MB image so HeyGen does not reject the entire render
          continue;
        }
        safePhotoUrls.push(rawUrl);
      } catch {
        safePhotoUrls.push(rawUrl);
      }
    }

    const agentPayload: Record<string, any> = {
      prompt: directorPrompt,
      mode: "generate",
      orientation: ratio === "16:9" ? "landscape" : "portrait",
      ...(identity.avatarId ? { avatar_id: identity.avatarId } : {}),
      ...(identity.voiceId ? { voice_id: identity.voiceId } : {}),
      ...(brandKitId ? { brand_kit_id: brandKitId } : {}),
      ...(safePhotoUrls.length > 0
        ? {
            files: safePhotoUrls.map((url) => ({
              type: "url",
              url,
            })),
          }
        : {}),
    };

    let res = await fetch(`${HEYGEN_BASE}/video-agents`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(agentPayload),
    });

    let json = await res.json().catch(() => ({}));

    // If an optional avatar_id/voice_id/brand_kit_id was rejected, retry once without optional IDs (keeping valid files objects)
    if (
      !res.ok &&
      (res.status === 400 || res.status === 422) &&
      (agentPayload.avatar_id || agentPayload.voice_id || agentPayload.brand_kit_id)
    ) {
      const { avatar_id, voice_id, brand_kit_id, ...cleanPayload } = agentPayload;
      res = await fetch(`${HEYGEN_BASE}/video-agents`, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(cleanPayload),
      });
      json = await res.json().catch(() => ({}));
    }

    if (
      !res.ok &&
      (res.status === 400 || res.status === 422) &&
      agentPayload.files &&
      /too large|maximum size/i.test(JSON.stringify(json || {}))
    ) {
      const { files: _droppedFiles, ...noFilesPayload } = agentPayload;
      res = await fetch(`${HEYGEN_BASE}/video-agents`, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(noFilesPayload),
      });
      json = await res.json().catch(() => ({}));
    }

    const sessionId =
      json?.data?.session_id || json?.session_id || json?.data?.id || "";
    const immediateVideoId =
      json?.data?.video_id || json?.video_id || "";

    if (!res.ok || (!sessionId && !immediateVideoId)) {
      const detailStr = Array.isArray(json?.detail)
        ? json.detail
            .map((d: any) => `${(d?.loc || []).join(".")}: ${d?.msg || ""}`)
            .join("; ")
        : typeof json?.detail === "string"
        ? json.detail
        : "";
      const errMsg =
        json?.error?.message ||
        (typeof json?.error === "string" ? json.error : "") ||
        detailStr ||
        json?.message ||
        `HeyGen Video Agent failed (HTTP ${res.status}).`;
      return NextResponse.json(
        { error: errMsg },
        { status: res.status >= 400 ? res.status : 500 }
      );
    }

    if (tenant?.id) {
      await supabase
        .from("social_video_jobs")
        .insert([
          {
            tenant_id: tenant.id,
            lead_id: leadId || null,
            template_id: resolvedTemplate,
            category: isClientVideo ? "verified_client" : "social",
            language: lang,
            aspect_ratio: ratio,
            title: resolvedTitle,
            script: preferredRawScript || spokenScript,
            cta_text: [built.ctaText, mergedVars.captureUrl].filter(Boolean).join("\n") || null,
            heygen_video_id: immediateVideoId || sessionId,
            status: "processing",
            batch_id: batchId || null,
          },
        ])
        .then(() => {}, () => {});
    }

    return NextResponse.json({
      success: true,
      sessionId: sessionId || null,
      videoId: immediateVideoId || null,
      hasDigitalTwin: identity.hasDigitalTwin,
      attachedPhotos: validPhotos.length,
      language: lang,
      aspectRatio: ratio,
      title: resolvedTitle,
      monthlyUsed: monthlyUsed + 1,
      monthlyLimit,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "HeyGen Video Agent request failed." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp = new URL(req.url).searchParams;
    if (sp.get("listLooks") === "1") {
      const hgKey = (process.env.HEYGEN_API_KEY || "").trim();
      if (!hgKey) {
        return NextResponse.json({ looks: [], error: "HEYGEN_API_KEY is not configured." });
      }
      const looks = await fetchAllPrivateHeyGenLooks(hgKey);
      if (sp.get("debug") === "1") {
        const probeUrls = [
          "${HEYGEN_BASE}/avatars/looks?avatar_type=photo_avatar&ownership=private&limit=10",
          "${HEYGEN_BASE}/avatars/looks?ownership=private&limit=10",
          "${HEYGEN_BASE}/avatars?ownership=private&limit=10",
          "https://api.heygen.com/v2/avatar_group.list?include_public=false",
        ];
        const probes = await Promise.all(
          probeUrls.map(async (u) => {
            try {
              const r = await fetch(u, { headers: { "x-api-key": hgKey }, cache: "no-store" });
              const txt = await r.text();
              return { url: u, status: r.status, sample: txt.slice(0, 300) };
            } catch (e: any) {
              return { url: u, status: 0, sample: String(e?.message || e) };
            }
          })
        );
        return NextResponse.json({ looksCount: looks.length, looks, probes });
      }
      const safeLooks = sp.get("includeTraining") === "1" ? looks : looks.filter((l) => l.type !== "digital_twin" && !/best_frame_selection/i.test(l.previewUrl)); return NextResponse.json({ looks: safeLooks });
    }
  } catch (e: any) {
    return NextResponse.json({ looks: [], error: e?.message || "Failed to load HeyGen looks." }, { status: 500 });
  }
  try {
    const apiKey = (process.env.HEYGEN_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "HEYGEN_API_KEY is missing." },
        { status: 400 }
      );
    }

    const listMode = req.nextUrl.searchParams.get("list") === "1";
    const tenantId = (req.nextUrl.searchParams.get("tenantId") || "").trim();

    if (listMode && tenantId) {
      const supabase = getAdminSupabase();
      const { data: jobs } = await supabase
        .from("social_video_jobs")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(8);

      return NextResponse.json({ jobs: jobs || [] });
    }

    const supabase = getAdminSupabase();
    const rawJobId = (req.nextUrl.searchParams.get("jobId") || "").trim();
    let sessionId = (req.nextUrl.searchParams.get("sessionId") || "").trim();
    let videoId = (req.nextUrl.searchParams.get("videoId") || "").trim();

    if (!sessionId && !videoId && !rawJobId) {
      return NextResponse.json(
        { error: "sessionId, videoId, or jobId query parameter is required." },
        { status: 400 }
      );
    }

    const markJobFailed = async (idToMatch: string, errMsg: string) => {
      if (!idToMatch) return;
      await supabase
        .from("social_video_jobs")
        .update({
          status: "failed",
          error_message: errMsg.slice(0, 400),
          updated_at: new Date().toISOString(),
        })
        .eq("heygen_video_id", idToMatch)
        .then(() => {}, () => {});
    };

    // If Refresh Renders passed a generic jobId, try Video Agent session first, then direct video
    if (rawJobId && !sessionId && !videoId) {
      sessionId = rawJobId;
    }

    // Stage 1: Poll Video Agent session until it assigns a video_id
    if (sessionId && !videoId) {
      const sessRes = await fetch(
        `${HEYGEN_BASE}/video-agents/${encodeURIComponent(sessionId)}`,
        { headers: { "x-api-key": apiKey }, cache: "no-store" }
      );
      const sessJson = await sessRes.json().catch(() => ({}));

      if (!sessRes.ok) {
        // If this ID is actually a direct video_id (not a session), fall through to Stage 2
        if (sessRes.status === 404 || sessRes.status === 400) {
          videoId = sessionId;
        } else {
          const msg =
            sessJson?.error?.message ||
            sessJson?.message ||
            `Video Agent session poll failed (HTTP ${sessRes.status})`;
          await markJobFailed(sessionId, msg);
          return NextResponse.json({ status: "failed", error: msg });
        }
      } else {
        const sess = sessJson?.data || sessJson || {};
        const sessStatus = String(sess.status || "processing").toLowerCase();
        videoId = String(sess.video_id || "").trim();

        if (sessStatus === "failed" || sessStatus === "cancelled") {
          const msg = String(
            sess.error?.message || sess.error || "Video Agent session failed."
          );
          await markJobFailed(sessionId, msg);
          return NextResponse.json({ status: "failed", error: msg });
        }

        if (sessStatus === "waiting_for_input") {
          const msg = String(
            sess.message ||
              "HeyGen Video Agent paused waiting for extra input. Try shortening the script or adding more listing details."
          );
          await markJobFailed(sessionId, msg);
          return NextResponse.json({
            status: "failed",
            heygenStatus: "waiting_for_input",
            error: msg,
          });
        }

        if (!videoId) {
          return NextResponse.json({
            status: "processing",
            stage: "directing_scenes",
            progress: sess.progress ?? null,
            heygenStatus: sessStatus,
          });
        }

        // Persist the assigned video_id so future refreshes go straight to Stage 2
        await supabase
          .from("social_video_jobs")
          .update({
            heygen_video_id: videoId,
            updated_at: new Date().toISOString(),
          })
          .eq("heygen_video_id", sessionId)
          .then(() => {}, () => {});
      }
    }

    // Stage 2: Poll GET /v3/videos/{video_id} for completed multi-scene MP4
    const pollRes = await fetch(
      `${HEYGEN_BASE}/videos/${encodeURIComponent(videoId)}`,
      { headers: { "x-api-key": apiKey }, cache: "no-store" }
    );
    const pollJson = await pollRes.json().catch(() => ({}));
    if (!pollRes.ok) {
      return NextResponse.json({
        status: "failed",
        error:
          pollJson?.error?.message ||
          pollJson?.message ||
          `Video status check failed (HTTP ${pollRes.status})`,
      });
    }

    const detail = pollJson?.data || pollJson || {};
    const rawStatus = String(detail.status || "processing").toLowerCase();
    const rawVideoUrl = String(
      detail.captioned_video_url || detail.video_url || ""
    ).trim();

    if (rawStatus === "completed" && rawVideoUrl) {
      let finalUrl = rawVideoUrl;
      try {
        const mp4Res = await fetch(rawVideoUrl);
        if (mp4Res.ok) {
          const buf = Buffer.from(await mp4Res.arrayBuffer());
          if (buf.byteLength > 0 && buf.byteLength < 50 * 1024 * 1024) {
            const safeId = videoId.replace(/[^A-Za-z0-9_-]/g, "");
            const storagePath = `heygen/${safeId}.mp4`;
            const { error: upErr } = await supabase.storage
              .from("branding")
              .upload(storagePath, buf, {
                contentType: "video/mp4",
                cacheControl: "31536000",
                upsert: true,
              });
            if (!upErr) {
              const { data: pub } = supabase.storage
                .from("branding")
                .getPublicUrl(storagePath);
              if (pub?.publicUrl) finalUrl = pub.publicUrl;
            }
          }
        }
      } catch {}

      await supabase
        .from("social_video_jobs")
        .update({
          status: "completed",
          heygen_video_id: videoId,
          video_url: finalUrl,
          thumbnail_url: detail.thumbnail_url || null,
          updated_at: new Date().toISOString(),
        })
        .or(`heygen_video_id.eq.${videoId}${sessionId ? `,heygen_video_id.eq.${sessionId}` : ""}`)
        .then(() => {}, () => {});

      return NextResponse.json({
        status: "completed",
        videoId,
        videoUrl: finalUrl,
        thumbnailUrl: detail.thumbnail_url || null,
        duration: detail.duration || null,
      });
    }

    if (rawStatus === "failed" || rawStatus === "cancelled") {
      const failReason =
        detail?.failure_message ||
        detail?.error?.message ||
        (typeof detail?.error === "string" ? detail.error : "") ||
        "Video rendering failed.";
      await markJobFailed(videoId, String(failReason));
      if (sessionId && sessionId !== videoId) await markJobFailed(sessionId, String(failReason));
      return NextResponse.json({ status: "failed", error: String(failReason) });
    }

    return NextResponse.json({
      status: "processing",
      stage: "rendering_video",
      videoId,
      heygenStatus: rawStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { status: "failed", error: err?.message || "Failed to poll HeyGen." },
      { status: 500 }
    );
  }
}
export async function DELETE(req: NextRequest) {
  try {
    const jobId = (req.nextUrl.searchParams.get("jobId") || "").trim();
    const tenantId = (req.nextUrl.searchParams.get("tenantId") || "").trim();
    if (!jobId || !tenantId) {
      return NextResponse.json(
        { error: "jobId and tenantId are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    const { data: targetJob } = await supabase
      .from("social_video_jobs")
      .select("id, video_url, title")
      .eq("id", jobId)
      .eq("tenant_id", tenantId)
      .maybeSingle();

    const { error } = await supabase
      .from("social_video_jobs")
      .delete()
      .eq("id", jobId)
      .eq("tenant_id", tenantId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Cancel any scheduled/queued social_posts that referenced this deleted video URL
    if (targetJob?.video_url) {
      await supabase
        .from("social_posts")
        .delete()
        .eq("tenant_id", tenantId)
        .eq("video_url", targetJob.video_url)
        .in("status", ["scheduled", "scheduled_direct", "queued"]);
    }

    // Remove from tenants.mainline_config.auto_post_video_ids AND clean any prompt-leaked recent_posts
    const { data: tenant } = await supabase
      .from("tenants")
      .select("mainline_config")
      .eq("id", tenantId)
      .maybeSingle();
    const cfg = (tenant?.mainline_config || {}) as Record<string, any>;
    const currentIds = Array.isArray(cfg.auto_post_video_ids)
      ? cfg.auto_post_video_ids.map(String)
      : [];
    const nextIds = currentIds.filter((id: string) => id !== jobId);
    const studioAuto = (cfg.social_autopost || {}) as Record<string, any>;
    const existingRecent = Array.isArray(studioAuto.recent_posts)
      ? studioAuto.recent_posts
      : [];
    const cleanedRecent = existingRecent.filter((rp: any) => {
      if (targetJob?.video_url && rp?.mediaUrl === targetJob.video_url) return false;
      if (/^Create a \d+-second vertical/i.test(String(rp?.caption || "").trim())) return false;
      return true;
    });

    await supabase
      .from("tenants")
      .update({
        mainline_config: {
          ...cfg,
          auto_post_video_ids: nextIds,
          social_autopost: {
            ...studioAuto,
            recent_posts: cleanedRecent,
          },
        },
      })
      .eq("id", tenantId);

    return NextResponse.json({ ok: true, deletedJobId: jobId });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete video job." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const jobId = String(body?.jobId || "").trim();
    const tenantId = String(body?.tenantId || "").trim();
    const newTitle = typeof body?.title === "string" ? body.title.trim() : "";
    const enabled = Boolean(body?.autoPost);

    if (!jobId || !tenantId) {
      return NextResponse.json(
        { error: "jobId and tenantId are required." },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();

    // Support renaming an AI Render title cleanly (only updates display title — never overwrites the spoken caption!)
    if (newTitle) {
      const { error: titleErr } = await supabase
        .from("social_video_jobs")
        .update({ title: newTitle.slice(0, 120), updated_at: new Date().toISOString() })
        .eq("id", jobId)
        .eq("tenant_id", tenantId);
      if (titleErr) {
        return NextResponse.json({ error: titleErr.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true, jobId, title: newTitle.slice(0, 120) });
    }
    const { data: tenant } = await supabase
      .from("tenants")
      .select("mainline_config")
      .eq("id", tenantId)
      .maybeSingle();

    const cfg = (tenant?.mainline_config || {}) as Record<string, any>;
    const currentIds = new Set<string>(
      Array.isArray(cfg.auto_post_video_ids)
        ? cfg.auto_post_video_ids.map(String)
        : []
    );

    if (enabled) {
      currentIds.add(jobId);
    } else {
      currentIds.delete(jobId);
    }

    const nextIds = Array.from(currentIds);
    const { error } = await supabase
      .from("tenants")
      .update({
        mainline_config: {
          ...cfg,
          auto_post_video_ids: nextIds,
        },
      })
      .eq("id", tenantId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, autoPostVideoIds: nextIds });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to update auto-post selection." },
      { status: 500 }
    );
  }
}