export const META_BILLING_HUB_URL = "https://business.facebook.com/latest/billing_hub/accounts";

export interface WabaPaymentConfigurationItem {
  configuration_name?: string;
  provider_name?: string;
  provider_mid?: string;
  status?: string;
  created_timestamp?: number;
  updated_timestamp?: number;
  [key: string]: unknown;
}

export interface WabaPaymentStatus {
  waba_id: string;
  waba_name?: string;
  has_payment_method: boolean;
  primary_funding_id?: string;
  payment_configuration?: string | Record<string, unknown>;
  payment_configurations: WabaPaymentConfigurationItem[];
  checked_at: string;
  error?: string;
}

interface MetaGraphErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: number;
  };
}

interface WabaFieldsResponse extends MetaGraphErrorPayload {
  id?: string;
  name?: string;
  primary_funding_id?: string;
  payment_configuration?: string | Record<string, unknown>;
  payment_configurations?:
    | WabaPaymentConfigurationItem[]
    | { data?: WabaPaymentConfigurationItem[] };
}

interface PaymentConfigurationsEdgeResponse extends MetaGraphErrorPayload {
  data?: WabaPaymentConfigurationItem[];
}

function normalizePaymentConfigurations(
  edgeData?: WabaPaymentConfigurationItem[],
  fieldValue?: WabaFieldsResponse["payment_configurations"],
): WabaPaymentConfigurationItem[] {
  if (Array.isArray(edgeData) && edgeData.length > 0) {
    return edgeData;
  }
  if (Array.isArray(fieldValue)) {
    return fieldValue;
  }
  if (fieldValue && typeof fieldValue === "object" && Array.isArray(fieldValue.data)) {
    return fieldValue.data;
  }
  return Array.isArray(edgeData) ? edgeData : [];
}

/**
 * Fetches WABA payment/billing setup from Meta Graph API using:
 * 1) GET /{WABA_ID}?fields=id,name,primary_funding_id,payment_configuration,payment_configurations
 * 2) GET /{WABA_ID}/payment_configurations
 */
export async function fetchWabaPaymentStatus({
  wabaId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v27.0",
}: {
  wabaId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<WabaPaymentStatus> {
  const checkedAt = new Date().toISOString();
  const headers = { Authorization: `Bearer ${accessToken}` };

  const fieldsUrl = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(
    wabaId,
  )}?fields=id,name,primary_funding_id,payment_configuration,payment_configurations`;
  const configsUrl = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(
    wabaId,
  )}/payment_configurations`;

  const [fieldsOutcome, configsOutcome] = await Promise.allSettled([
    fetch(fieldsUrl, { headers, cache: "no-store" }),
    fetch(configsUrl, { headers, cache: "no-store" }),
  ]);

  let fieldsPayload: WabaFieldsResponse | null = null;
  let configsPayload: PaymentConfigurationsEdgeResponse | null = null;
  let fieldsError: string | undefined;
  let configsError: string | undefined;

  if (fieldsOutcome.status === "fulfilled") {
    const data = (await fieldsOutcome.value.json().catch(() => ({}))) as WabaFieldsResponse;
    if (fieldsOutcome.value.ok && !data.error) {
      fieldsPayload = data;
    } else {
      fieldsError = data.error?.message || `HTTP ${fieldsOutcome.value.status}`;
    }
  } else {
    fieldsError =
      fieldsOutcome.reason instanceof Error
        ? fieldsOutcome.reason.message
        : "Failed to query WABA fields";
  }

  if (configsOutcome.status === "fulfilled") {
    const data = (await configsOutcome.value
      .json()
      .catch(() => ({}))) as PaymentConfigurationsEdgeResponse;
    if (configsOutcome.value.ok && !data.error) {
      configsPayload = data;
    } else {
      configsError = data.error?.message || `HTTP ${configsOutcome.value.status}`;
    }
  } else {
    configsError =
      configsOutcome.reason instanceof Error
        ? configsOutcome.reason.message
        : "Failed to query payment_configurations";
  }

  const primaryFundingId =
    typeof fieldsPayload?.primary_funding_id === "string" &&
    fieldsPayload.primary_funding_id.trim().length > 0
      ? fieldsPayload.primary_funding_id.trim()
      : undefined;

  const paymentConfiguration = fieldsPayload?.payment_configuration ?? undefined;
  const paymentConfigurations = normalizePaymentConfigurations(
    configsPayload?.data,
    fieldsPayload?.payment_configurations,
  );

  const hasPaymentMethod = Boolean(
    primaryFundingId ||
      (paymentConfiguration &&
        (typeof paymentConfiguration === "string"
          ? paymentConfiguration.trim().length > 0
          : Object.keys(paymentConfiguration).length > 0)) ||
      paymentConfigurations.length > 0,
  );

  const bothFailed = !fieldsPayload && !configsPayload;

  return {
    waba_id: fieldsPayload?.id || wabaId,
    waba_name: fieldsPayload?.name || undefined,
    has_payment_method: hasPaymentMethod,
    primary_funding_id: primaryFundingId,
    payment_configuration: paymentConfiguration,
    payment_configurations: paymentConfigurations,
    checked_at: checkedAt,
    ...(bothFailed ? { error: fieldsError || configsError || "Meta API request failed" } : {}),
  };
}
