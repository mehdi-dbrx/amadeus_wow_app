# Amadeus Flight Operations Dashboard

A real-time flight operations dashboard built with React, TypeScript, and Shadcn-ui, deployed on Databricks Apps.

## Features

- 📊 Real-time flight data from Databricks SQL
- 📅 Interactive date picker with flight filtering
- 🎨 Modern UI with Tailwind CSS and Shadcn-ui
- 🚀 Deployed as a Databricks App
- ⚙️ MCP server for executing mitigation strategies
- 💬 AI-powered operations advisor chat

## Technologies

- **Frontend**: React, TypeScript, Vite
- **UI Components**: Shadcn-ui, Tailwind CSS
- **Backend**: Express.js (Node.js)
- **MCP Server**: FastAPI, Python (Model Context Protocol)
- **Data Source**: Databricks SQL Warehouse
- **Deployment**: Databricks Apps

## Local Development

### Prerequisites

- Node.js & npm - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)
- Databricks account with access to SQL Warehouse

### Setup

```sh
# Clone the repository
git clone <YOUR_GIT_URL>
cd amadeus

# Install dependencies
npm install

# Configure Databricks connection
cp app.yaml.template app.yaml
# Edit app.yaml with your credentials:
# - DATABRICKS_HOST: Your Databricks workspace URL
# - DATABRICKS_TOKEN: Your personal access token
# - SQL_WAREHOUSE_ID: Your SQL warehouse ID

# Build the frontend
npm run build

# Start the development server
npm start
```

The app will be available at `http://localhost:8000`

### MCP Server (Optional for Local Development)

The application uses an MCP (Model Context Protocol) server to execute mitigation strategies. For local development, you can run a local MCP server:

**Prerequisites:**

- Python 3.11+
- `uv` package manager (`pip install uv`)

**Setup and Run:**

```sh
# Navigate to MCP server directory
cd mcp

# Install dependencies
uv sync

# Configure environment (if not already done)
cp app.yaml.template app.yaml
# Edit mcp/app.yaml with your Databricks credentials

# Run the MCP server locally
export PORT=8001 HOST=0.0.0.0 DATABRICKS_HOST="..." DATABRICKS_TOKEN="..." SQL_WAREHOUSE_ID="..."
uv run amadeus-mcp-server
```

The MCP server will start on `http://localhost:8001` (default port). The main app will automatically connect to it if no `MCP_SERVER_URL` environment variable is set.

**Note:** In production (Databricks Apps), the MCP server is deployed separately and the main app connects to it via the `MCP_SERVER_URL` configured in `app.yaml`.

**Testing the MCP Server:**

```sh
# Health check
curl http://localhost:8001/health

# List available tools
curl http://localhost:8001/api/tools
```

For more details, see [`mcp/README.md`](mcp/README.md).

## Deployment to Databricks Apps

### Prerequisites

1. **Databricks CLI** installed and configured
   ```sh
   # Install Databricks CLI
   pip install databricks-cli
   
   # Authenticate
   databricks auth login --host https://your-workspace.cloud.databricks.com --profile <profile-name>
   ```

2. **Databricks SQL Warehouse** with access to flight data table

### Deployment Steps

1. **Update Configuration**
   ```sh
   cp app.yaml.template app.yaml
   ```
   
   Edit `app.yaml` with your Databricks credentials:
   - `DATABRICKS_HOST`: Your workspace URL (e.g., `https://e2-demo-field-eng.cloud.databricks.com`)
   - `DATABRICKS_TOKEN`: Your Databricks personal access token
   - `SQL_WAREHOUSE_ID`: Your SQL warehouse ID
   - `SERVING_ENDPOINT`: (Optional) Your serving endpoint name

2. **Build the Application**
   ```sh
   npm run build
   ```

3. **Prepare Deployment Package**
   ```sh
   # Create deployment directory
   mkdir -p deploy
   
   # Copy necessary files
   cp app.yaml deploy/
   cp index.cjs deploy/
   cp -r dist deploy/
   
   # Create minimal package.json for production
   cat > deploy/package.json << 'EOF'
   {
     "name": "amadeus-app",
     "version": "1.0.0",
     "dependencies": {
       "express": "^4.18.2",
       "cors": "^2.8.5",
       "axios": "^1.6.0",
       "js-yaml": "^4.1.0"
     }
   }
   EOF
   ```

4. **Upload to Databricks Workspace**
   ```sh
   # Create workspace directory
   databricks workspace mkdirs /Workspace/Users/<your-email>/apps/amadeus --profile <profile-name>
   
   # Upload deployment files
   databricks workspace import_dir deploy /Workspace/Users/<your-email>/apps/amadeus --profile <profile-name> --overwrite
   ```

5. **Deploy the App**
   ```sh
   # Create and deploy the app
   databricks apps create amadeus --profile <profile-name>
   databricks apps deploy amadeus \
     --source-code-path /Workspace/Users/<your-email>/apps/amadeus \
     --profile <profile-name>
   ```

6. **Check App Status**
   ```sh
   databricks apps get amadeus --profile <profile-name>
   ```

### Update Existing Deployment

```sh
# Build latest changes
npm run build

# Update deployment package
cp -r dist deploy/
cp index.cjs deploy/
cp app.yaml deploy/

# Sync to workspace
databricks workspace import_dir deploy /Workspace/Users/<your-email>/apps/amadeus --profile <profile-name> --overwrite

# Redeploy
databricks apps deploy amadeus \
  --source-code-path /Workspace/Users/<your-email>/apps/amadeus \
  --profile <profile-name>
```

## Project Structure

```
amadeus/
├── src/                    # React frontend source
│   ├── components/         # UI components
│   ├── pages/             # Page components
│   └── lib/               # Utilities
├── mcp/                   # MCP server (separate service)
│   ├── src/amadeus_mcp_server/  # MCP server source code
│   ├── app.yaml           # MCP server config (gitignored)
│   └── app.yaml.template  # MCP server config template
├── dist/                  # Built frontend (generated)
├── index.cjs              # Express server
├── app.yaml              # Databricks app config (gitignored)
├── app.yaml.template     # Template for app.yaml
└── package.json          # Dependencies
```

## API Endpoints

### Main Application (Express Server)

- `GET /api/flights?date=YYYY-MM-DD` - Fetch flights for a specific date
- `GET /api/health` - Health check endpoint
- `POST /api/chat` - Chat proxy endpoint (if configured)
- `POST /api/execute-mitigation` - Execute mitigation strategies (calls MCP server)

### MCP Server (FastAPI)

- `GET /health` - Health check endpoint
- `GET /api/tools` - List available MCP tools
- `POST /api/execute/{strategy}` - Execute mitigation strategy (e.g., `accommodation`, `diversion`, `mass_rebooking`)
- `POST /mcp/` - MCP protocol endpoint (streamable HTTP)

## Environment Variables

### Main Application (`app.yaml`)

- `DATABRICKS_HOST` - Your Databricks workspace URL
- `DATABRICKS_TOKEN` - Personal access token
- `SQL_WAREHOUSE_ID` - SQL warehouse ID for queries
- `SERVING_ENDPOINT` - (Optional) Model serving endpoint
- `MCP_SERVER_URL` - (Optional) Remote MCP server URL. If not set, defaults to `http://localhost:8001` for local development
- `LOCAL_MCP_SERVER_URL` - (Optional) Override for local MCP server URL (takes precedence over `MCP_SERVER_URL`)

### MCP Server (`mcp/app.yaml`)

- `DATABRICKS_HOST` - Your Databricks workspace URL
- `DATABRICKS_TOKEN` - Personal access token
- `SQL_WAREHOUSE_ID` - SQL warehouse ID for queries
- `PORT` - Server port (default: 8001)
- `HOST` - Server host (default: 0.0.0.0)

## Security Notes

⚠️ **Important**: Never commit `app.yaml` to version control as it contains sensitive credentials. The file is gitignored by default.

## Troubleshooting

### App fails to start

- Check logs: Navigate to the app in Databricks UI and view logs
- Verify all environment variables in `app.yaml` are correct
- Ensure SQL warehouse ID is valid and accessible

### No data appears

- Check that the SQL table exists and has data
- Verify SQL warehouse permissions
- Check date range - data is available from Oct 5-7, 2025

### Build fails

- Run `npm install` to ensure all dependencies are installed
- Check Node.js version (requires Node 18+)

### MCP server connection issues

- Ensure the MCP server is running if using local development (`uv run amadeus-mcp-server` in `mcp/` directory)
- Check that the MCP server port (default: 8001) matches what the main app expects
- Verify `MCP_SERVER_URL` in `app.yaml` points to the correct server (local or remote)
- Test MCP server health: `curl http://localhost:8001/health`

## License

MIT
