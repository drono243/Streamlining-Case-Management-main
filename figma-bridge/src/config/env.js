import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Resolve project root .env location reliably regardless of current working directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: envPath });

const PLACEHOLDER_TOKENS = new Set([
  'your_figma_token_here',
  'your_token_here',
  'replace_with_token'
]);

/**
 * Safely masks an API token to prevent credential leakage in logs.
 * @param {string} token
 * @returns {string}
 */
export function maskToken(token) {
  if (!token || typeof token !== 'string') {
    return '[NOT SET]';
  }
  const trimmed = token.trim();
  if (PLACEHOLDER_TOKENS.has(trimmed.toLowerCase())) {
    return '[PLACEHOLDER]';
  }
  if (trimmed.length <= 8) {
    return '***';
  }
  const prefix = trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}...${suffix}`;
}

/**
 * Validates essential environment variables.
 * @throws {Error} If FIGMA_TOKEN is missing or set to placeholder value.
 */
export function validateEnv() {
  const token = process.env.FIGMA_TOKEN?.trim();

  if (!token) {
    throw new Error(
      'Environment validation failed: FIGMA_TOKEN is missing. Please define it in your .env file.'
    );
  }

  if (PLACEHOLDER_TOKENS.has(token.toLowerCase())) {
    throw new Error(
      'Environment validation failed: FIGMA_TOKEN is set to default placeholder. Please replace it with your actual Figma Personal Access Token.'
    );
  }
}

/**
 * Checks if a valid non-placeholder token is present without throwing.
 * @returns {boolean}
 */
export function isTokenConfigured() {
  const token = process.env.FIGMA_TOKEN?.trim();
  return Boolean(token && !PLACEHOLDER_TOKENS.has(token.toLowerCase()));
}

export const config = Object.freeze({
  figmaToken: process.env.FIGMA_TOKEN?.trim() || '',
  figmaBaseUrl: process.env.FIGMA_BASE_URL?.trim() || 'https://api.figma.com/v1',
  defaultFileKey: process.env.FIGMA_FILE_KEY?.trim() || '',
  isConfigured: isTokenConfigured()
});

