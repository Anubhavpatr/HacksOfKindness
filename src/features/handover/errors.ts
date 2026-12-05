export const HANDOVER_ERROR_MESSAGES = {
  invalid_input: "Provide 1–6,000 characters of synthetic notes and explicitly confirm they are synthetic.",
  invalid_json: "Provide a valid JSON handover request.",
  too_large: "The handover request must be 48 KiB or smaller.",
  cross_origin: "Cross-origin writes are not allowed.",
  unsupported_type: "Use application/json for handover requests.",
  request_timeout: "The handover request took too long to read. Please try again.",
  not_configured: "Live handover structuring is not configured.",
  provider_credentials: "Groq could not authorize extraction or access the selected model. Check the server-side key and handover model, then restart. Review ISBAR manually meanwhile.",
  provider_rate_limit: "Groq extraction is rate limited or its quota is unavailable. Wait before trying again, or review ISBAR manually.",
  provider_rejected: "Groq rejected the extraction request. Check that the selected model supports strict structured outputs. Review ISBAR manually meanwhile.",
  provider_failed: "The handover provider is unavailable. Please try again.",
  provider_timeout: "The handover provider took too long. Please try again.",
  invalid_output: "The provider did not return a supported extractive handover. Review the source notes and try again.",
} as const;

export type HandoverErrorCode = keyof typeof HANDOVER_ERROR_MESSAGES;

export class HandoverError extends Error {
  constructor(public readonly code: HandoverErrorCode) {
    super(HANDOVER_ERROR_MESSAGES[code]);
    this.name = "HandoverError";
  }
}

export const HANDOVER_ERROR_STATUS: Record<HandoverErrorCode, number> = {
  invalid_input: 400, invalid_json: 400, too_large: 413,
  cross_origin: 403, unsupported_type: 415, request_timeout: 408,
  not_configured: 503, provider_credentials: 502, provider_rate_limit: 502, provider_rejected: 502, provider_failed: 502, provider_timeout: 504, invalid_output: 502,
};
