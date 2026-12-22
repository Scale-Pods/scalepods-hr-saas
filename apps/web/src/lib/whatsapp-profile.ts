export interface WhatsAppPhoneHealth {
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  messaging_limit_tier?: string;
  name_status?: string;
  code_verification_status?: string;
  updated_at: string;
}

export interface WhatsAppBusinessProfile {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  profile_picture_url?: string;
  websites?: string[];
  vertical?: string;
}

export const WHATSAPP_BUSINESS_VERTICALS = [
  "PROF_SERVICES",
  "TECH",
  "EDU",
  "FINANCE",
  "HEALTH",
  "RETAIL",
  "OTHER",
] as const;

export async function fetchWhatsAppPhoneHealthAndProfile({
  phoneNumberId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  phoneNumberId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<{ health: WhatsAppPhoneHealth; profile: WhatsAppBusinessProfile }> {
  const [phoneRes, profileRes] = await Promise.all([
    fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier,name_status,code_verification_status`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    ),
    fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    ),
  ]);

  const phoneJson = (await phoneRes.json().catch(() => ({}))) as Record<string, unknown>;
  if (!phoneRes.ok) {
    throw new Error(
      (phoneJson.error as { message?: string } | undefined)?.message ||
        `Failed to fetch phone health (${phoneRes.status})`,
    );
  }

  const profileJson = (await profileRes.json().catch(() => ({}))) as {
    data?: Array<WhatsAppBusinessProfile>;
  };
  const profile = profileJson.data?.[0] || {};

  return {
    health: {
      display_phone_number:
        typeof phoneJson.display_phone_number === "string"
          ? phoneJson.display_phone_number
          : undefined,
      verified_name:
        typeof phoneJson.verified_name === "string" ? phoneJson.verified_name : undefined,
      quality_rating:
        typeof phoneJson.quality_rating === "string" ? phoneJson.quality_rating : undefined,
      messaging_limit_tier:
        typeof phoneJson.messaging_limit_tier === "string"
          ? phoneJson.messaging_limit_tier
          : undefined,
      name_status: typeof phoneJson.name_status === "string" ? phoneJson.name_status : undefined,
      code_verification_status:
        typeof phoneJson.code_verification_status === "string"
          ? phoneJson.code_verification_status
          : undefined,
      updated_at: new Date().toISOString(),
    },
    profile,
  };
}

export async function updateWhatsAppBusinessProfile({
  phoneNumberId,
  accessToken,
  input,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  phoneNumberId: string;
  accessToken: string;
  input: {
    about?: string;
    address?: string;
    description?: string;
    email?: string;
    websites?: string[];
    vertical?: string;
    profile_picture_handle?: string;
  };
  graphVersion?: string;
}): Promise<void> {
  const payload: Record<string, unknown> = {
    messaging_product: "whatsapp",
  };
  if (input.about !== undefined) payload.about = input.about.trim().slice(0, 139);
  if (input.address !== undefined) payload.address = input.address.trim().slice(0, 256);
  if (input.description !== undefined) payload.description = input.description.trim().slice(0, 512);
  if (input.email !== undefined) payload.email = input.email.trim().slice(0, 128);
  if (input.vertical !== undefined) payload.vertical = input.vertical;
  if (input.websites !== undefined) {
    payload.websites = input.websites
      .map((w) => w.trim())
      .filter(Boolean)
      .slice(0, 2);
  }
  if (input.profile_picture_handle) {
    payload.profile_picture_handle = input.profile_picture_handle;
  }

  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/whatsapp_business_profile`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(errJson.error?.message || `Meta profile update failed (${res.status})`);
  }
}
