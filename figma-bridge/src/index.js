import { config, validateEnv, isTokenConfigured, maskToken } from './config/env.js';
import { figmaService, FigmaService } from './services/figmaService.js';
import { parseApiError } from './utils/errorHandler.js';

/**
 * Parses CLI arguments into structured options.
 * Supports:
 *   node src/index.js <fileKey> [nodeId]
 *   node src/index.js --file <fileKey> --node <nodeId>
 *   node src/index.js --help
 *
 * @param {string[]} args
 * @returns {{ fileKey: string|null, nodeId: string|null, showHelp: boolean }}
 */
function parseArgs(args) {
  let fileKey = null;
  let nodeId = null;
  let showHelp = false;

  const positional = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      showHelp = true;
    } else if (arg === '--file' || arg === '-f') {
      fileKey = args[++i] || null;
    } else if (arg === '--node' || arg === '-n') {
      nodeId = args[++i] || null;
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    }
  }

  if (!fileKey && positional.length > 0) {
    fileKey = positional[0];
  }
  if (!nodeId && positional.length > 1) {
    nodeId = positional[1];
  }

  if (!fileKey && config.defaultFileKey) {
    fileKey = config.defaultFileKey;
  }

  return { fileKey, nodeId, showHelp };
}

function printUsage() {
  console.log(`
=============================================================
                  FIGMA BRIDGE CLI
=============================================================
A clean and reliable Figma REST API integration tool.

Usage:
  npm start -- <file-key-or-url> [node-id]
  npm run test:connection -- <file-key-or-url>
  node src/index.js <file-key-or-url> [node-id]

Options:
  --file, -f <key>    Specify Figma file key or full Figma file URL
  --node, -n <id>     Specify Figma node ID (e.g. "0:1" or "123:456")
  --help, -h          Display this help documentation

Examples:
  npm run test:connection -- aBcDeFg123456
  node src/index.js https://www.figma.com/design/aBcDeFg123456/My-Design
  node src/index.js aBcDeFg123456 0:1
=============================================================
`);
}

async function main() {
  const args = process.argv.slice(2);
  const { fileKey, nodeId, showHelp } = parseArgs(args);

  if (showHelp) {
    printUsage();
    process.exit(0);
  }

  console.log('\n=============================================================');
  console.log('              FIGMA REST API INTEGRATION');
  console.log('=============================================================');

  // Verify token configuration without exposing secrets
  const tokenStatus = maskToken(config.figmaToken);
  console.log(`[*] Token Status: ${tokenStatus}`);

  if (!isTokenConfigured()) {
    console.error('\n[!] Configuration Required:');
    console.error('    FIGMA_TOKEN is not set or is still using the placeholder in .env.');
    console.error('\n    To get started:');
    console.error('    1. Copy .env.example to .env (if not already present).');
    console.error('    2. Generate a Personal Access Token in Figma:');
    console.error('       Settings -> Security -> Personal access tokens');
    console.error('    3. Set FIGMA_TOKEN=your_token in .env');
    console.error('    4. Run: npm run test:connection -- <your-file-key>');
    console.log('=============================================================\n');
    process.exit(1);
  }

  // Safe to validate environment strictly
  try {
    validateEnv();
  } catch (err) {
    console.error(`\n[!] Configuration Error: ${err.message}`);
    process.exit(1);
  }

  try {
    if (fileKey) {
      const cleanKey = FigmaService.extractFileKey(fileKey);
      console.log(`[*] Target File Key: ${cleanKey}`);
      console.log('[*] Connecting to Figma API (fetching metadata)...');

      const metadata = await figmaService.getFileMetadata(cleanKey);

      console.log('\n-------------------------------------------------------------');
      console.log('[+] SUCCESS: Connected to Figma API successfully!');
      console.log('-------------------------------------------------------------');
      console.log(`  File Name     : ${metadata.name}`);
      console.log(`  File Key      : ${metadata.key}`);
      console.log(`  Last Modified : ${metadata.lastModified}`);
      console.log(`  Version ID    : ${metadata.version}`);
      console.log(`  Editor Type   : ${metadata.editorType || 'figma'}`);
      console.log(`  User Role     : ${metadata.role || 'viewer'}`);
      console.log(`  Pages (${metadata.pageCount})    :`);
      metadata.pages.forEach((page, index) => {
        console.log(`    ${index + 1}. [${page.id}] ${page.name}`);
      });

      if (nodeId) {
        console.log('\n[*] Fetching specific node...');
        const nodeData = await figmaService.getNode(cleanKey, nodeId);
        const node = nodeData.node;
        console.log('-------------------------------------------------------------');
        console.log(`[+] Node Found: ${nodeId}`);
        console.log('-------------------------------------------------------------');
        console.log(`  Node Name     : ${node.document?.name || 'Unnamed'}`);
        console.log(`  Node Type     : ${node.document?.type || 'Unknown'}`);
        console.log(`  Children Count: ${node.document?.children?.length ?? 0}`);
      }
    } else {
      // No file key provided: Test connection using /v1/me user endpoint
      console.log('[*] No file key specified in CLI arguments or .env.');
      console.log('[*] Testing API connectivity with authenticated profile (/v1/me)...');

      const result = await figmaService.testConnection();

      console.log('\n-------------------------------------------------------------');
      console.log('[+] SUCCESS: Figma API Authentication Verified!');
      console.log('-------------------------------------------------------------');
      console.log(`  User Handle   : ${result.user.handle}`);
      console.log(`  User Email    : ${result.user.email}`);
      console.log(`  User ID       : ${result.user.id}`);
      console.log('\n[i] Tip: To query a specific file, provide its key:');
      console.log('    npm run test:connection -- <file-key>');
    }

    console.log('=============================================================\n');
    process.exit(0);
  } catch (error) {
    const apiError = parseApiError(error, 'CLI');

    console.error('\n-------------------------------------------------------------');
    console.error('[-] ERROR: Figma API request failed.');
    console.error('-------------------------------------------------------------');
    console.error(`  Message     : ${apiError.message}`);
    if (apiError.statusCode) {
      console.error(`  Status Code : ${apiError.statusCode}`);
    }
    if (apiError.details?.figmaMessage) {
      console.error(`  Figma Detail: ${apiError.details.figmaMessage}`);
    }
    console.error('\n  Troubleshooting:');
    if (apiError.statusCode === 401) {
      console.error('  - Verify that FIGMA_TOKEN in .env is valid and not expired.');
    } else if (apiError.statusCode === 403) {
      console.error('  - Ensure your Figma token has read scopes ("file_content:read").');
      console.error('  - Confirm your Figma account has permission to view this file.');
    } else if (apiError.statusCode === 404) {
      console.error('  - Confirm the file key or node ID exists in Figma.');
    } else {
      console.error('  - Check your network connectivity and Figma service status.');
    }
    console.error('=============================================================\n');
    process.exit(1);
  }
}

main();

