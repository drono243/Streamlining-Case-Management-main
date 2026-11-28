import axios from 'axios';
import { config, validateEnv } from '../config/env.js';
import { parseApiError, FigmaApiError } from '../utils/errorHandler.js';

/**
 * Service class for interacting with the Figma REST API v1.
 */
export class FigmaService {
  /**
   * @param {object} [options]
   * @param {string} [options.token] - Figma Personal Access Token
   * @param {string} [options.baseURL] - Base URL for Figma API
   * @param {number} [options.timeout] - Request timeout in milliseconds
   */
  constructor(options = {}) {
    this.token = options.token ?? config.figmaToken;
    this.baseURL = options.baseURL ?? config.figmaBaseUrl ?? 'https://api.figma.com/v1';
    this.timeout = options.timeout ?? 15000;

    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: this.timeout,
      headers: {
        'X-Figma-Token': this.token,
        Accept: 'application/json'
      }
    });
  }

  /**
   * Validates that an active token is configured before sending network requests.
   * @private
   */
  _ensureAuthenticated() {
    if (!this.token || this.token === 'your_figma_token_here') {
      validateEnv();
    }
  }

  /**
   * Cleans a file key string or extracts it if a full Figma URL was provided.
   * @param {string} fileKeyOrUrl
   * @returns {string}
   */
  static extractFileKey(fileKeyOrUrl) {
    if (!fileKeyOrUrl || typeof fileKeyOrUrl !== 'string') {
      throw new FigmaApiError('File key or URL must be a non-empty string', 400);
    }

    const trimmed = fileKeyOrUrl.trim();

    // Check if input is a Figma URL (e.g., https://www.figma.com/design/:fileKey/:title or /file/:fileKey/...)
    const urlPattern = /(?:figma\.com\/(?:file|design|proto)\/([a-zA-Z0-9_-]+))/i;
    const match = trimmed.match(urlPattern);

    if (match && match[1]) {
      return match[1];
    }

    // Strip leading/trailing slashes or query parameters if any
    return trimmed.split('?')[0].replace(/^\/+|\/+$/g, '');
  }

  /**
   * Fetches the complete Figma file data document.
   * Official Endpoint: GET /v1/files/:file_key
   *
   * @param {string} fileKey - Figma file key or full URL
   * @param {object} [options] - Additional query parameters (depth, version, geometry)
   * @returns {Promise<object>} Complete file JSON
   */
  async getFile(fileKey, options = {}) {
    this._ensureAuthenticated();
    const cleanKey = FigmaService.extractFileKey(fileKey);

    try {
      const response = await this.client.get(`/files/${encodeURIComponent(cleanKey)}`, {
        params: options
      });
      return response.data;
    } catch (error) {
      throw parseApiError(error, `FigmaService.getFile(${cleanKey})`);
    }
  }

  /**
   * Fetches lightweight metadata of a Figma file (depth=1).
   * Retrieves high-level properties without loading the entire canvas document tree.
   *
   * @param {string} fileKey - Figma file key or full URL
   * @returns {Promise<object>} File metadata summary
   */
  async getFileMetadata(fileKey) {
    this._ensureAuthenticated();
    const cleanKey = FigmaService.extractFileKey(fileKey);

    try {
      const response = await this.client.get(`/files/${encodeURIComponent(cleanKey)}`, {
        params: { depth: 1 }
      });

      const data = response.data;
      const pages = (data.document?.children || []).map((page) => ({
        id: page.id,
        name: page.name,
        type: page.type
      }));

      return {
        key: cleanKey,
        name: data.name,
        lastModified: data.lastModified,
        thumbnailUrl: data.thumbnailUrl,
        version: data.version,
        role: data.role,
        editorType: data.editorType,
        schemaVersion: data.schemaVersion,
        pageCount: pages.length,
        pages
      };
    } catch (error) {
      throw parseApiError(error, `FigmaService.getFileMetadata(${cleanKey})`);
    }
  }

  /**
   * Fetches a specific node from a Figma file.
   * Official Endpoint: GET /v1/files/:file_key/nodes?ids=:node_id
   *
   * @param {string} fileKey - Figma file key or full URL
   * @param {string} nodeId - Target node ID (e.g., '0:1' or '123:456')
   * @param {object} [options] - Query options (geometry, depth, version)
   * @returns {Promise<object>} Node data payload
   */
  async getNode(fileKey, nodeId, options = {}) {
    this._ensureAuthenticated();
    const cleanKey = FigmaService.extractFileKey(fileKey);

    if (!nodeId || typeof nodeId !== 'string') {
      throw new FigmaApiError('Node ID must be a non-empty string', 400);
    }

    try {
      const response = await this.client.get(`/files/${encodeURIComponent(cleanKey)}/nodes`, {
        params: {
          ids: nodeId.trim(),
          ...options
        }
      });

      const nodeResult = response.data?.nodes?.[nodeId.trim()];
      if (!nodeResult) {
        throw new FigmaApiError(
          `Node with ID "${nodeId}" not found in file ${cleanKey}`,
          404,
          { fileKey: cleanKey, nodeId }
        );
      }

      return {
        fileKey: cleanKey,
        nodeId: nodeId.trim(),
        node: nodeResult,
        name: response.data.name,
        lastModified: response.data.lastModified,
        thumbnailUrl: response.data.thumbnailUrl
      };
    } catch (error) {
      throw parseApiError(error, `FigmaService.getNode(${cleanKey}, ${nodeId})`);
    }
  }

  /**
   * Retrieves profile information for the authenticated user to verify token validity.
   * Official Endpoint: GET /v1/me
   *
   * @returns {Promise<object>} Authenticated user profile
   */
  async getCurrentUser() {
    this._ensureAuthenticated();
    try {
      const response = await this.client.get('/me');
      return response.data;
    } catch (error) {
      throw parseApiError(error, 'FigmaService.getCurrentUser');
    }
  }

  /**
   * Validates API connectivity.
   * If a fileKey is supplied, verifies both token and file accessibility.
   * If no fileKey is supplied, verifies token against the /me endpoint.
   *
   * @param {string} [fileKey] - Optional file key to test
   * @returns {Promise<object>} Connectivity test result
   */
  async testConnection(fileKey = null) {
    this._ensureAuthenticated();

    if (fileKey) {
      const metadata = await this.getFileMetadata(fileKey);
      return {
        mode: 'file_and_token',
        connected: true,
        file: metadata
      };
    }

    const user = await this.getCurrentUser();
    return {
      mode: 'token_profile',
      connected: true,
      user: {
        id: user.id,
        handle: user.handle,
        email: user.email
      }
    };
  }
}

// Export singleton instance initialized with current environment config
export const figmaService = new FigmaService();
export default figmaService;

