/**
 * Custom error class for Figma API interactions.
 */
export class FigmaApiError extends Error {
  /**
   * @param {string} message - Human-readable error description
   * @param {number|null} statusCode - HTTP response status code
   * @param {object} [details] - Additional diagnostic details (sanitized)
   */
  constructor(message, statusCode = null, details = {}) {
    super(message);
    this.name = 'FigmaApiError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Sanitizes headers and config objects to eliminate any leaked credentials.
 * @param {object} headers
 * @returns {object}
 */
export function sanitizeHeaders(headers = {}) {
  if (!headers || typeof headers !== 'object') {
    return {};
  }
  const clean = { ...headers };
  const sensitiveKeys = ['x-figma-token', 'authorization', 'cookie', 'token'];
  for (const key of Object.keys(clean)) {
    if (sensitiveKeys.includes(key.toLowerCase())) {
      clean[key] = '[REDACTED]';
    }
  }
  return clean;
}

/**
 * Parses an Axios or runtime error and returns a normalized, sanitized FigmaApiError.
 * @param {unknown} error
 * @param {string} [context]
 * @returns {FigmaApiError}
 */
export function parseApiError(error, context = 'Figma API') {
  if (error instanceof FigmaApiError) {
    return error;
  }

  // Axios HTTP error with response from Figma
  if (error?.isAxiosError && error.response) {
    const status = error.response.status;
    const responseData = error.response.data;
    const figmaErrMsg = typeof responseData === 'object' && responseData !== null
      ? responseData.err || responseData.message || null
      : null;

    let friendlyMessage = '';

    switch (status) {
      case 400:
        friendlyMessage = `Bad Request (400): Invalid request parameters or malformed identifier. ${figmaErrMsg || ''}`.trim();
        break;
      case 401:
        friendlyMessage = 'Authentication Failed (401): Invalid or expired Figma Personal Access Token. Verify FIGMA_TOKEN in your .env file.';
        break;
      case 403:
        friendlyMessage = `Access Forbidden (403): Your Figma token does not have access to this resource or lacks necessary permissions. ${figmaErrMsg || ''}`.trim();
        break;
      case 404:
        friendlyMessage = `Resource Not Found (404): The requested Figma file or node ID does not exist, or you lack read access. ${figmaErrMsg || ''}`.trim();
        break;
      case 429:
        friendlyMessage = 'Rate Limit Exceeded (429): You have exceeded Figma API request rate limits. Please wait before retrying.';
        break;
      case 500:
      case 502:
      case 503:
      case 504:
        friendlyMessage = `Figma Server Error (${status}): Figma API is currently experiencing internal issues. Please retry shortly.`;
        break;
      default:
        friendlyMessage = `HTTP Error (${status}): ${figmaErrMsg || error.response.statusText || 'Unexpected response'}`;
        break;
    }

    return new FigmaApiError(
      `[${context}] ${friendlyMessage}`,
      status,
      {
        figmaMessage: figmaErrMsg,
        url: error.config?.url ? error.config.url.split('?')[0] : undefined
      }
    );
  }

  // Network error or timeout (no response from server)
  if (error?.isAxiosError && error.request) {
    if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
      return new FigmaApiError(
        `[${context}] Network Timeout: Figma API did not respond within the allocated timeout window.`,
        null,
        { code: error.code }
      );
    }
    return new FigmaApiError(
      `[${context}] Network Error: Unable to reach Figma API servers. Check your internet connectivity or proxy settings.`,
      null,
      { code: error.code }
    );
  }

  // Generic runtime error
  const message = error instanceof Error ? error.message : String(error);
  return new FigmaApiError(`[${context}] ${message}`, null);
}

