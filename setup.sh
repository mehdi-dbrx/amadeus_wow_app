#!/bin/bash

# Databricks App Setup Script
# This script helps you set up your app for Databricks deployment

echo "🚀 Databricks App Setup"
echo "======================="
echo ""

# Check if app.yaml exists
if [ -f "app.yaml" ]; then
    echo "✅ app.yaml already exists"
else
    echo "📝 Creating app.yaml from template..."
    if [ -f "app.yaml.template" ]; then
        cp app.yaml.template app.yaml
        echo "✅ Created app.yaml (remember to update with your credentials)"
    else
        echo "❌ Error: app.yaml.template not found"
        exit 1
    fi
fi

echo ""
echo "📦 Installing dependencies..."
npm install

echo ""
echo "🏗️  Building the application..."
npm run build

echo ""
echo "✅ Setup complete!"
echo ""
echo "📝 Next steps:"
echo "   1. Edit app.yaml with your Databricks credentials:"
echo "      - DATABRICKS_HOST"
echo "      - DATABRICKS_TOKEN"
echo "      - SERVING_ENDPOINT"
echo ""
echo "   2. Test locally: npm start"
echo ""
echo "   3. Deploy to Databricks:"
echo "      databricks apps deploy <app-name> --source-dir ."
echo ""
echo "For detailed instructions, see DEPLOYMENT.md"

