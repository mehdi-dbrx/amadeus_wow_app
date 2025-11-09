# Amadeus Flight Operations Dashboard

A real-time flight operations dashboard built with React, TypeScript, and Shadcn-ui, deployed on Databricks Apps.

## Features

- 📊 Real-time flight data from Databricks SQL
- 📅 Interactive date picker with flight filtering
- 🎨 Modern UI with Tailwind CSS and Shadcn-ui
- 🚀 Deployed as a Databricks App

## Technologies

- **Frontend**: React, TypeScript, Vite
- **UI Components**: Shadcn-ui, Tailwind CSS
- **Backend**: Express.js (Node.js)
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
├── dist/                  # Built frontend (generated)
├── index.cjs              # Express server
├── app.yaml              # Databricks app config (gitignored)
├── app.yaml.template     # Template for app.yaml
└── package.json          # Dependencies
```

## API Endpoints

- `GET /api/flights?date=YYYY-MM-DD` - Fetch flights for a specific date
- `GET /api/health` - Health check endpoint
- `POST /api/chat` - Chat proxy endpoint (if configured)

## Environment Variables

Set in `app.yaml`:

- `DATABRICKS_HOST` - Your Databricks workspace URL
- `DATABRICKS_TOKEN` - Personal access token
- `SQL_WAREHOUSE_ID` - SQL warehouse ID for queries
- `SERVING_ENDPOINT` - (Optional) Model serving endpoint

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

## License

MIT
