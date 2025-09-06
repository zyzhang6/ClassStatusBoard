#!/bin/bash

# Simple AWS Deployment Script
set -e

# Configuration
STACK_NAME="class-status-dashboard"
REGION="us-east-1"
KEY_PAIR_NAME="class-status-dashboard-key"

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() {
    echo -e "${GREEN}[$(date +'%Y-%m-%d %H:%M:%S')] $1${NC}"
}

error() {
    echo -e "${RED}[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1${NC}"
    exit 1
}

warn() {
    echo -e "${YELLOW}[$(date +'%Y-%m-%d %H:%M:%S')] WARNING: $1${NC}"
}

log "Starting simple AWS deployment..."

# Deploy infrastructure
log "Deploying infrastructure..."
aws cloudformation deploy \
    --template-file aws/cloudformation/simple-infrastructure.yaml \
    --stack-name "$STACK_NAME" \
    --parameter-overrides KeyPairName="$KEY_PAIR_NAME" \
    --capabilities CAPABILITY_IAM \
    --region "$REGION"

# Get instance information
log "Getting instance information..."
INSTANCE_ID=$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$REGION" \
    --query 'Stacks[0].Outputs[?OutputKey==`InstanceId`].OutputValue' \
    --output text)

PUBLIC_IP=$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$REGION" \
    --query 'Stacks[0].Outputs[?OutputKey==`PublicIP`].OutputValue' \
    --output text)

PUBLIC_DNS=$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$REGION" \
    --query 'Stacks[0].Outputs[?OutputKey==`PublicDNS`].OutputValue' \
    --output text)

log "Instance created: $INSTANCE_ID"
log "Public IP: $PUBLIC_IP"
log "Public DNS: $PUBLIC_DNS"

# Wait for instance to be ready
log "Waiting for instance to be ready..."
aws ec2 wait instance-status-ok --instance-ids "$INSTANCE_ID" --region "$REGION"

# Create deployment package
log "Creating deployment package..."
zip -r app-deployment.zip . \
    -x "*.git*" "node_modules/*" "*.log" "class-status-dashboard-key.pem" \
    "deployment-summary.txt" "*.zip" ".DS_Store"

# Copy deployment package to instance
log "Copying application to instance..."
scp -i class-status-dashboard-key.pem -o StrictHostKeyChecking=no \
    app-deployment.zip ec2-user@$PUBLIC_IP:/tmp/

# Deploy application on instance
log "Deploying application on instance..."
ssh -i class-status-dashboard-key.pem -o StrictHostKeyChecking=no ec2-user@$PUBLIC_IP << 'EOF'
# Extract application
cd /var/www/class-status-dashboard
sudo unzip -o /tmp/app-deployment.zip
sudo chown -R ec2-user:ec2-user /var/www/class-status-dashboard

# Install dependencies
npm ci --production

# Create data directory
mkdir -p data/backups
chmod 755 data

# Initialize database
node backend/database/schema.js

# Create environment file
cp .env.production .env

# Configure nginx
sudo tee /etc/nginx/conf.d/class-status-dashboard.conf > /dev/null << 'NGINX_EOF'
server {
    listen 80;
    server_name _;
    
    location /api/health {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
    
    location /css/ {
        alias /var/www/class-status-dashboard/frontend/css/;
        expires 1y;
    }
    
    location /js/ {
        alias /var/www/class-status-dashboard/frontend/js/;
        expires 1y;
    }
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }
    
    location /socket.io/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
NGINX_EOF

# Test nginx configuration
sudo nginx -t

# Start nginx
sudo systemctl start nginx

# Start application with PM2
export NODE_ENV=production
pm2 start ecosystem.config.js --env production

# Save PM2 configuration
pm2 save

# Setup PM2 startup
pm2 startup systemd -u ec2-user --hp /home/ec2-user

echo "Application deployed successfully!"
EOF

# Clean up
rm app-deployment.zip

# Health check
log "Performing health check..."
sleep 10

if curl -f -s "http://$PUBLIC_IP/api/health" > /dev/null; then
    log "Health check passed!"
else
    warn "Health check failed, but deployment completed"
fi

echo ""
echo "========================================="
echo "         DEPLOYMENT COMPLETED"
echo "========================================="
echo "Application URL: http://$PUBLIC_DNS"
echo "Health Check: http://$PUBLIC_DNS/api/health"
echo "SSH Access: ssh -i class-status-dashboard-key.pem ec2-user@$PUBLIC_IP"
echo "Instance ID: $INSTANCE_ID"
echo "Public IP: $PUBLIC_IP"
echo "========================================="
echo ""

log "AWS deployment completed successfully!"