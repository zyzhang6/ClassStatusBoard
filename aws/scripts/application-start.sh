#!/bin/bash

# CodeDeploy Application Start Hook
# This script starts the application after installation

set -e

APP_DIR="/var/www/class-status-dashboard"
LOG_FILE="/var/log/codedeploy-agent/application-start.log"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

error() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1" | tee -a "$LOG_FILE"
    exit 1
}

log "Starting application-start hook..."

# Change to application directory
cd "$APP_DIR" || error "Failed to change to application directory"

# Install dependencies
log "Installing Node.js dependencies..."
npm ci --production || error "Failed to install dependencies"

# Create data directory
log "Setting up data directory..."
mkdir -p data/backups
chown -R ec2-user:ec2-user data

# Initialize database if it doesn't exist
if [ ! -f "data/class_status.db" ]; then
    log "Initializing database..."
    node backend/database/schema.js || error "Failed to initialize database schema"
    
    # Only seed if this is a fresh installation
    if [ -f "backend/database/seed.js" ]; then
        node backend/database/seed.js || log "Database seeding failed (may be expected)"
    fi
fi

# Set proper permissions
log "Setting file permissions..."
chown -R ec2-user:ec2-user "$APP_DIR"
chmod -R 755 "$APP_DIR"

# Configure nginx
log "Configuring nginx..."
cat > /etc/nginx/conf.d/class-status-dashboard.conf << 'EOF'
server {
    listen 80;
    server_name _;
    
    # Security headers
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";
    add_header Referrer-Policy strict-origin-when-cross-origin;
    
    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;
    
    # Health check endpoint (for ALB)
    location /api/health {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Quick timeout for health checks
        proxy_connect_timeout 5s;
        proxy_send_timeout 5s;
        proxy_read_timeout 5s;
    }
    
    # Static files
    location /css/ {
        alias /var/www/class-status-dashboard/frontend/css/;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
    
    location /js/ {
        alias /var/www/class-status-dashboard/frontend/js/;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
    
    # Proxy to Node.js application
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Timeouts
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
    
    # WebSocket support
    location /socket.io/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

# Test nginx configuration
nginx -t || error "Nginx configuration test failed"

# Start nginx
systemctl start nginx || error "Failed to start nginx"
systemctl enable nginx

# Start application with PM2
log "Starting application with PM2..."
export NODE_ENV=production
pm2 start ecosystem.config.js --env production || error "Failed to start application with PM2"

# Save PM2 configuration
pm2 save || log "Failed to save PM2 configuration"

# Setup PM2 startup script
pm2 startup systemd -u ec2-user --hp /home/ec2-user || log "Failed to setup PM2 startup"

# Wait for application to start
log "Waiting for application to start..."
sleep 10

# Verify application is running
if ! pm2 list | grep -q "online"; then
    error "Application failed to start"
fi

log "Application-start hook completed successfully"