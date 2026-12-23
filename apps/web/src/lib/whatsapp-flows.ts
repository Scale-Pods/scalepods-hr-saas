import crypto from "node:crypto";

export interface WhatsAppFlowPreview {
  preview_url: string;
  expires_at?: string;
}

export interface WhatsAppFlowValidationError {
  error?: string;
  error_type?: string;
  message?: string;
  line_start?: number;
  line_end?: number;
  column_start?: number;
  column_end?: number;
  pointers?: Array<{ path?: string }>;
}

export interface WhatsAppFlowHealthStatus {
  can_send_message?: string;
  entities?: Array<{
    entity_type?: string;
    id?: string;
    can_send_message?: string;
    errors?: Array<{
      error_code?: number;
      error_description?: string;
      possible_solution?: string;
    }>;
  }>;
}

export interface WhatsAppFlowSummary {
  id: string;
  name: string;
  status: string;
  categories?: string[];
  validation_errors?: WhatsAppFlowValidationError[];
  json_version?: string;
  data_api_version?: string;
  endpoint_uri?: string;
  preview?: WhatsAppFlowPreview;
  health_status?: WhatsAppFlowHealthStatus;
}

export function buildCandidateScreeningFlowJson() {
  return {
    version: "6.0",
    screens: [
      {
        id: "SCREENING_QUESTIONS",
        title: "Quick Candidate Screening",
        terminal: true,
        layout: {
          type: "SingleColumnLayout",
          children: [
            {
              type: "TextHeading",
              text: "Before we schedule your interview",
            },
            {
              type: "TextInput",
              name: "notice_period",
              label: "Notice Period (days)",
              input_type: "number",
              required: true,
            },
            {
              type: "TextInput",
              name: "expected_ctc",
              label: "Expected Compensation",
              input_type: "text",
              required: true,
            },
            {
              type: "TextArea",
              name: "availability_notes",
              label: "Preferred interview days / times",
              required: false,
            },
            {
              type: "Footer",
              label: "Submit",
              "on-click-action": {
                name: "complete",
                payload: {
                  // biome-ignore lint/suspicious/noTemplateCurlyInString: Meta Flow JSON expression
                  notice_period: "${form.notice_period}",
                  // biome-ignore lint/suspicious/noTemplateCurlyInString: Meta Flow JSON expression
                  expected_ctc: "${form.expected_ctc}",
                  // biome-ignore lint/suspicious/noTemplateCurlyInString: Meta Flow JSON expression
                  availability_notes: "${form.availability_notes}",
                },
              },
            },
          ],
        },
      },
    ],
  };
}

export function buildInterviewSlotPickerFlowJson() {
  return {
    version: "6.0",
    screens: [
      {
        id: "SLOT_PICKER",
        title: "Pick Your Interview Slot",
        terminal: true,
        layout: {
          type: "SingleColumnLayout",
          children: [
            {
              type: "TextHeading",
              text: "Select your preferred interview window",
            },
            {
              type: "DatePicker",
              name: "preferred_date",
              label: "Preferred Date",
              required: true,
            },
            {
              type: "Dropdown",
              name: "preferred_window",
              label: "Preferred Time Window",
              required: true,
              "data-source": [
                { id: "morning", title: "Morning (9:00 AM – 12:00 PM)" },
                { id: "afternoon", title: "Afternoon (12:00 PM – 4:00 PM)" },
                { id: "evening", title: "Evening (4:00 PM – 7:00 PM)" },
              ],
            },
            {
              type: "Footer",
              label: "Confirm Slot",
              "on-click-action": {
                name: "complete",
                payload: {
                  // biome-ignore lint/suspicious/noTemplateCurlyInString: Meta Flow JSON expression
                  preferred_date: "${form.preferred_date}",
                  // biome-ignore lint/suspicious/noTemplateCurlyInString: Meta Flow JSON expression
                  preferred_window: "${form.preferred_window}",
                },
              },
            },
          ],
        },
      },
    ],
  };
}

const FLOW_DETAIL_FIELDS = [
  "id",
  "name",
  "status",
  "categories",
  "validation_errors",
  "json_version",
  "data_api_version",
  "endpoint_uri",
  "preview.invalidate(false)",
  "health_status",
].join(",");

export async function listWabaFlows({
  wabaId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  wabaId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<WhatsAppFlowSummary[]> {
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/flows?fields=${encodeURIComponent(FLOW_DETAIL_FIELDS)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const json = (await res.json().catch(() => ({}))) as {
    data?: WhatsAppFlowSummary[];
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `Failed to list WhatsApp Flows (${res.status})`);
  }
  return Array.isArray(json.data) ? json.data : [];
}

export async function getWabaFlowDetails({
  flowId,
  accessToken,
  invalidatePreview = false,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  flowId: string;
  accessToken: string;
  invalidatePreview?: boolean;
  graphVersion?: string;
}): Promise<{ flow: WhatsAppFlowSummary; flowJson: Record<string, unknown> | null }> {
  const fields = [
    "id",
    "name",
    "status",
    "categories",
    "validation_errors",
    "json_version",
    "data_api_version",
    "endpoint_uri",
    `preview.invalidate(${invalidatePreview ? "true" : "false"})`,
    "health_status",
  ].join(",");

  const [detailRes, assetsRes] = await Promise.all([
    fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}?fields=${encodeURIComponent(fields)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    ),
    fetch(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}/assets`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  const detailJson = (await detailRes.json().catch(() => ({}))) as WhatsAppFlowSummary & {
    error?: { message?: string };
  };
  if (!detailRes.ok || !detailJson.id) {
    throw new Error(
      detailJson.error?.message || `Failed to fetch WhatsApp Flow (${detailRes.status})`,
    );
  }

  let flowJson: Record<string, unknown> | null = null;
  if (assetsRes.ok) {
    const assetsPayload = (await assetsRes.json().catch(() => ({}))) as {
      data?: Array<{ name?: string; asset_type?: string; download_url?: string }>;
    };
    const flowAsset = assetsPayload.data?.find(
      (a) => a.asset_type === "FLOW_JSON" || a.name === "flow.json",
    );
    if (flowAsset?.download_url) {
      const dlRes = await fetch(flowAsset.download_url).catch(() => null);
      if (dlRes?.ok) {
        flowJson = (await dlRes.json().catch(() => null)) as Record<string, unknown> | null;
      }
    }
  }

  return { flow: detailJson, flowJson };
}

export async function updateWabaFlow({
  flowId,
  accessToken,
  name,
  categories,
  endpointUri,
  flowJson,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  flowId: string;
  accessToken: string;
  name?: string;
  categories?: string[];
  endpointUri?: string;
  flowJson?: Record<string, unknown>;
  graphVersion?: string;
}): Promise<{ success: boolean; validation_errors?: WhatsAppFlowValidationError[] }> {
  const metadataPatch: Record<string, unknown> = {};
  if (typeof name === "string" && name.trim()) metadataPatch.name = name.trim();
  if (Array.isArray(categories) && categories.length > 0) metadataPatch.categories = categories;
  if (typeof endpointUri === "string") metadataPatch.endpoint_uri = endpointUri.trim();

  if (Object.keys(metadataPatch).length > 0) {
    const metaRes = await fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metadataPatch),
      },
    );
    const metaJson = (await metaRes.json().catch(() => ({}))) as {
      success?: boolean;
      error?: { message?: string };
    };
    if (!metaRes.ok) {
      throw new Error(metaJson.error?.message || `Failed to update Flow (${metaRes.status})`);
    }
  }

  let validationErrors: WhatsAppFlowValidationError[] | undefined;
  if (flowJson) {
    const fd = new FormData();
    fd.append("name", "flow.json");
    fd.append("asset_type", "FLOW_JSON");
    fd.append(
      "file",
      new Blob([JSON.stringify(flowJson)], { type: "application/json" }),
      "flow.json",
    );
    const assetRes = await fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}/assets`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      },
    );
    const assetJson = (await assetRes.json().catch(() => ({}))) as {
      validation_errors?: WhatsAppFlowValidationError[];
      error?: { message?: string };
    };
    if (!assetRes.ok) {
      throw new Error(
        assetJson.error?.message || `Failed to upload Flow JSON (${assetRes.status})`,
      );
    }
    validationErrors = assetJson.validation_errors;
  }

  return { success: true, validation_errors: validationErrors };
}

export async function publishWabaFlow({
  flowId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  flowId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<{ success: boolean }> {
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}/publish`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    error?: { message?: string; error_user_msg?: string };
  };
  if (!res.ok) {
    throw new Error(
      json.error?.error_user_msg || json.error?.message || `Failed to publish Flow (${res.status})`,
    );
  }
  return { success: true };
}

export async function deprecateWabaFlow({
  flowId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  flowId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<{ success: boolean }> {
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}/deprecate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    error?: { message?: string; error_user_msg?: string };
  };
  if (!res.ok) {
    throw new Error(
      json.error?.error_user_msg ||
        json.error?.message ||
        `Failed to deprecate Flow (${res.status})`,
    );
  }
  return { success: true };
}

export async function deleteWabaFlow({
  flowId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  flowId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<{ success: boolean }> {
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    error?: { message?: string; error_user_msg?: string };
  };
  if (!res.ok) {
    throw new Error(
      json.error?.error_user_msg || json.error?.message || `Failed to delete Flow (${res.status})`,
    );
  }
  return { success: true };
}

export async function createAndPublishWabaFlow({
  wabaId,
  accessToken,
  name,
  categories = ["OTHER"],
  flowJson,
  publish = true,
  endpointUri,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  wabaId: string;
  accessToken: string;
  name: string;
  categories?: string[];
  flowJson: Record<string, unknown>;
  publish?: boolean;
  endpointUri?: string;
  graphVersion?: string;
}): Promise<{
  id: string;
  status: string;
  validation_errors?: unknown[];
  publish_error?: string;
}> {
  const createRes = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/flows`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name,
        categories,
        ...(endpointUri ? { endpoint_uri: endpointUri } : {}),
      }),
    },
  );
  const createJson = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !createJson.id) {
    throw new Error(createJson.error?.message || `Failed to create Flow (${createRes.status})`);
  }

  const flowId = createJson.id;
  const fd = new FormData();
  fd.append("name", "flow.json");
  fd.append("asset_type", "FLOW_JSON");
  fd.append(
    "file",
    new Blob([JSON.stringify(flowJson)], { type: "application/json" }),
    "flow.json",
  );

  const assetRes = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}/assets`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: fd,
    },
  );
  const assetJson = (await assetRes.json().catch(() => ({}))) as {
    validation_errors?: unknown[];
    error?: { message?: string };
  };
  if (!assetRes.ok) {
    throw new Error(assetJson.error?.message || `Failed to upload Flow JSON (${assetRes.status})`);
  }

  if (publish && (!assetJson.validation_errors || assetJson.validation_errors.length === 0)) {
    const pubRes = await fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(flowId)}/publish`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (pubRes.ok) {
      return { id: flowId, status: "PUBLISHED", validation_errors: assetJson.validation_errors };
    }
    const pubJson = (await pubRes.json().catch(() => ({}))) as {
      error?: { message?: string; error_user_msg?: string };
    };
    return {
      id: flowId,
      status: "DRAFT",
      validation_errors: assetJson.validation_errors,
      publish_error: pubJson.error?.error_user_msg || pubJson.error?.message,
    };
  }

  return { id: flowId, status: "DRAFT", validation_errors: assetJson.validation_errors };
}

/**
 * Decrypts an incoming Meta WhatsApp Flow Data Exchange request payload.
 */
export function decryptFlowRequest(
  body: {
    encrypted_flow_data: string;
    encrypted_aes_key: string;
    initial_vector: string;
  },
  privatePem: string,
): {
  decryptedBody: Record<string, unknown>;
  aesKeyBuffer: Buffer;
  initialVectorBuffer: Buffer;
} {
  const encryptedAesKey = Buffer.from(body.encrypted_aes_key, "base64");
  const aesKeyBuffer = crypto.privateDecrypt(
    {
      key: privatePem,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    encryptedAesKey,
  );

  const initialVectorBuffer = Buffer.from(body.initial_vector, "base64");
  const flowDataBuffer = Buffer.from(body.encrypted_flow_data, "base64");
  const tagLength = 16;
  const encryptedText = flowDataBuffer.subarray(0, -tagLength);
  const authTag = flowDataBuffer.subarray(-tagLength);

  const decipher = crypto.createDecipheriv("aes-128-gcm", aesKeyBuffer, initialVectorBuffer);
  decipher.setAuthTag(authTag);

  const decryptedStr = Buffer.concat([decipher.update(encryptedText), decipher.final()]).toString(
    "utf8",
  );
  return {
    decryptedBody: JSON.parse(decryptedStr) as Record<string, unknown>,
    aesKeyBuffer,
    initialVectorBuffer,
  };
}

/**
 * Encrypts a Meta WhatsApp Flow Data Exchange response using inverted IV + AES-128-GCM.
 */
export function encryptFlowResponse(
  response: Record<string, unknown>,
  aesKeyBuffer: Buffer,
  initialVectorBuffer: Buffer,
): string {
  const flippedIv = Buffer.alloc(initialVectorBuffer.length);
  for (let i = 0; i < initialVectorBuffer.length; i += 1) {
    flippedIv[i] = ~initialVectorBuffer[i];
  }
  const cipher = crypto.createCipheriv("aes-128-gcm", aesKeyBuffer, flippedIv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(response), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return encrypted.toString("base64");
}
