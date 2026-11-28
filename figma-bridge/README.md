# figma-bridge

A clean, modular, and reliable Node.js integration for the official **Figma REST API v1**.

---

## Table of Contents

- [Overview](#overview)
- [Folder Structure](#folder-structure)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration)
  - [Obtaining a Figma Personal Access Token](#obtaining-a-figma-personal-access-token)
  - [Obtaining a Figma File Key and Node ID](#obtaining-a-figma-file-key-and-node-id)
- [Usage & CLI Commands](#usage--cli-commands)
  - [Testing API Connectivity](#testing-api-connectivity)
  - [Inspecting a Specific File](#inspecting-a-specific-file)
  - [Inspecting a Specific Node](#inspecting-a-specific-node)
- [API Service Methods](#api-service-methods)
- [Common Errors & Troubleshooting](#common-errors--troubleshooting)
- [Security Best Practices](#security-best-practices)

---

## Overview

`figma-bridge` provides a hardened, developer-friendly client to interact with Figma's REST API:
- **Zero Token Leakage:** Credentials are never printed in console logs, sanitized during error logging, and masked in all status outputs.
- **Lightweight Metadata Fetching:** Supports fetching high-level file metadata (`depth=1`) to avoid massive payload downloads when only verifying status.
- **Node-Level Retrieval:** Retrieve specific frames, components, or layers by node ID.
- **ES Modules:** Built with standard Node.js ES Modules (`import`/`export`).
- **Robust Error Handling:** Translates HTTP status codes (400, 401, 403, 404, 429, 500) into actionable diagnostic messages.

---

## Folder Structure

```text
figma-bridge/
├── src/
│   ├── config/
│   │   └── env.js              # Environment variable loading & validation
│   ├── services/
│   │   └── figmaService.js     # Figma REST API client (files, metadata, nodes)
│   ├── utils/
│   │   └── errorHandler.js     # Error formatting & credential sanitization
│   └── index.js                # CLI entry point & connection tester
├── .env                        # Local secrets (git-ignored)
├── .env.example                # Example environment template
├── .gitignore                  # Git ignore rules
├── package.json                # Project manifest and npm scripts
└── README.md                   # Documentation
```

---

## Prerequisites

- **Node.js** (v18.0.0 or higher recommended)
- **npm** (v9.0.0 or higher)
- A **Figma account**

---

## Installation

1. Navigate to the project directory:
   ```bash
   cd figma-bridge
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

---

## Configuration

Copy `.env.example` to create your local `.env` file:

```bash
cp .env.example .env
```

Your `.env` file should look like this:

```env
# Figma Personal Access Token
FIGMA_TOKEN=your_figma_token_here

# Optional: Default file key to query when testing
FIGMA_FILE_KEY=
```

### Obtaining a Figma Personal Access Token

1. Open [Figma](https://www.figma.com/) in your browser or desktop application.
2. Click your profile icon in the top-left corner and select **Settings**.
3. Go to the **Security** tab.
4. Scroll to **Personal access tokens** and click **Generate new token**.
5. Give your token an identifiable name (e.g., `figma-bridge-cli`).
6. Select the necessary scopes:
   - For file read operations, ensure **`file_content:read`** is checked.
7. Click **Generate token** and copy the value immediately.
8. Paste it into your `.env` file:
   ```env
   FIGMA_TOKEN=figd_abc123xyz...
   ```

> **Security Warning:** Figma will never display this token again. Store it securely and never commit your `.env` file to version control.

### Obtaining a Figma File Key and Node ID

A Figma file URL follows this structure:

```text
https://www.figma.com/design/<FILE_KEY>/<FILE_NAME>?node-id=<NODE_ID>
```

- **File Key:** The alphanumeric string between `/design/` (or `/file/`) and the file name.
  - *Example:* For `https://www.figma.com/design/AbCdEf123456/Mobile-App`, the file key is `AbCdEf123456`.
- **Node ID:** Visible in the URL query parameter `?node-id=0-1` when you select a specific layer or frame in Figma.
  - *Note:* URL encoding often uses a dash (e.g., `0-1`) while Figma's API accepts colon format (`0:1`). Both `0:1` and `0-1` can be passed.

---

## Usage & CLI Commands

`figma-bridge` comes configured with convenient npm scripts:

### Testing API Connectivity

If no file key is provided, the CLI tests authentication against the official Figma `/v1/me` endpoint:

```bash
npm run test:connection
```

*Example Output:*
```text
=============================================================
              FIGMA REST API INTEGRATION
=============================================================
[*] Token Status: figd...cdef
[*] No file key specified in CLI arguments or .env.
[*] Testing API connectivity with authenticated profile (/v1/me)...

-------------------------------------------------------------
[+] SUCCESS: Figma API Authentication Verified!
-------------------------------------------------------------
  User Handle   : John Doe
  User Email    : john@example.com
  User ID       : 1234567890
=============================================================
```

### Inspecting a Specific File

Pass the file key as a command-line argument:

```bash
npm run test:connection -- <file-key>
# or
npm start -- <file-key>
# or using full URL
node src/index.js https://www.figma.com/design/AbCdEf123456/My-File
```

*Example Output:*
```text
=============================================================
              FIGMA REST API INTEGRATION
=============================================================
[*] Token Status: figd...cdef
[*] Target File Key: AbCdEf123456
[*] Connecting to Figma API (fetching metadata)...

-------------------------------------------------------------
[+] SUCCESS: Connected to Figma API successfully!
-------------------------------------------------------------
  File Name     : Mobile App UI Kit
  File Key      : AbCdEf123456
  Last Modified : 2026-10-15T08:30:00Z
  Version ID    : 987654321
  Editor Type   : figma
  User Role     : viewer
  Pages (2)     :
    1. [0:1] Cover
    2. [1:2] Components
=============================================================
```

### Inspecting a Specific Node

Query a specific layer, frame, or component by passing the node ID as the second argument:

```bash
node src/index.js <file-key> "1:2"
# or
npm run test:connection -- <file-key> "1:2"
```

---

## API Service Methods

The service module can be imported directly into any Node.js backend:

```javascript
import { figmaService, FigmaService } from './src/services/figmaService.js';

// 1. Fetch file metadata (depth=1)
const metadata = await figmaService.getFileMetadata('AbCdEf123456');
console.log(metadata.name, metadata.pages);

// 2. Fetch full file document
const fileData = await figmaService.getFile('AbCdEf123456');

// 3. Fetch specific node
const nodeData = await figmaService.getNode('AbCdEf123456', '0:1');
console.log(nodeData.node);

// 4. Instantiate with custom credentials
const customService = new FigmaService({
  token: 'custom_token_here',
  timeout: 20000
});
```

---

## Common Errors & Troubleshooting

| Status Code | Error Message | Solution |
| :--- | :--- | :--- |
| **401** | `Authentication Failed (401)` | The token in `.env` is invalid or expired. Generate a new Personal Access Token in Figma and update `.env`. |
| **403** | `Access Forbidden (403)` | Ensure your token has the **`file_content:read`** scope and that your Figma account has at least viewer permissions on the target file. |
| **404** | `Resource Not Found (404)` | Check that the file key or node ID is correct. The file may have been moved, deleted, or you might lack access. |
| **429** | `Rate Limit Exceeded (429)` | You have exceeded Figma API request rate limits. Wait a few moments before sending subsequent requests. |
| **500 / 502** | `Figma Server Error` | Figma service is temporarily experiencing difficulties. Check [Figma Status](https://status.figma.com/). |
| **ECONNABORTED** | `Network Timeout` | The request exceeded the configured timeout window. Verify your internet connection or increase the timeout setting. |

---

## Security Best Practices

1. **Never commit `.env`:** The `.gitignore` file is preconfigured to ignore `.env` and `node_modules/`.
2. **Token Sanitization:** Error logs strip out all authorization headers and credentials before printing to stdout/stderr.
3. **Environment Validation:** Startup scripts validate the presence of required variables and block placeholder execution.
4. **Least Privilege:** Always configure tokens with only the minimal scopes required for your integration (`file_content:read`).

