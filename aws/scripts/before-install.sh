#!/bin/bash

# CodeDeploy Before Install Hook
# This script runs before the application is installed

set -e

LOG_FILE="/var/log/codedeploy-agent/before-install.log"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

error() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1" | tee -a "$LOG_FILE"
    exit 1
}

log "Starting before-install hook..."

# Stop existing application
if pgrep -f "node.*server.js" > /dev/null; then
    log "Stopping existing Node.js application..."
    pkill -f "node.*server.js" || true
fi

# Stop PM2 processes
if command -v pm2 &> /dev/null; then
    log "Stopping PM2 processes..."
    pm2 stop all || true
    pm2 delete all || true
fi

# Create application directory
log "Creating application directory..."
mkdir -p /var/www/class-status-dashboard
chown ec2-user:ec2-user /var/www/class-status-dashboard

# Create logs directory
mkdir -p /var/log/class-status-dashboard
chown ec2-user:ec2-user /var/log/class-status-dashboard

# Install/update Node.js if needed
if ! command -v node &> /dev/null || [[ $(node --version | cut -d'v' -f2 | cut -d'.' -f1) -lt 18 ]]; then
    log "Installing/updating Node.js..."
    curl -fsSL https://rpm.nodesource.com/setup_18.x | bash -
    yum install -y nodejs
fi

# Install/update PM2 if needed
if ! command -v pm2 &> /dev/null; then
    log "Installing PM2..."
    npm install -g pm2
fi

# Install nginx if not present
if ! command -v nginx &> /dev/null; then
    log "Installing nginx..."
    amazon-linux-extras install nginx1 -y
    systemctl enable nginx
fi

# Update system packages
log "Updating system packages..."
yum update -y

log "Before-install hook completed successfully"