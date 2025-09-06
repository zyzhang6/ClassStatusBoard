#!/bin/bash

# Production Deployment Script for Class Status Dashboard
# This script handles the deployment process for the application

set -e  # Exit on any error

# Configuration
APP_NAME="class-status-dashboard"
APP_DIR="/var/www/$APP_NAME"
BACKUP_DIR="/var/backups/$APP_NAME"
LOG_FILE="/var/log/$APP_NAME-deploy.log"
NODE_ENV="production"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Logging function
log() {
    echo -e "${GREEN}[$(date +'%Y-%m-%d %H:%M:%S')] $1${NC}" | tee -a "$LOG_FILE"
}

error() {
    echo -e "${RED}[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1${NC}" | tee -a "$LOG_FILE"
    exit 1
}

warn() {
    echo -e "${YELLOW}[$(date +'%Y-%m-%d %H:%M:%S')] WARNING: $1${NC}" | tee -a "$LOG_FILE"
}

# Check if running as root or with sudo
check_permissions() {
    if [[ $EUID -ne 0 ]]; then
        error "This script must be run as root or with sudo"
    fi
}

# Check system requirements
check_requirements() {
    log "Checking system requirements..."
    
    # Check Node.js
    if ! command -v node &> /dev/null; then
        error "Node.js is not installed"
    fi
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        error "npm is not installed"
    fi
    
    # Check PM2
    if ! command -v pm2 &> /dev/null; then
        log "Installing PM2..."
        npm install -g pm2
    fi
    
    # Check git
    if ! command -v git &> /dev/null; then
        error "git is not installed"
    fi
    
    log "System requirements check passed"
}

# Create necessary directories
setup_directories() {
    log "Setting up directories..."
    
    mkdir -p "$APP_DIR"
    mkdir -p "$BACKUP_DIR"
    mkdir -p "$(dirname "$LOG_FILE")"
    mkdir -p "/var/log/$APP_NAME"
    
    # Set proper permissions
    chown -R www-data:www-data "$APP_DIR"
    chown -R www-data:www-data "/var/log/$APP_NAME"
    
    log "Directories setup completed"
}

# Backup current deployment
backup_current() {
    if [ -d "$APP_DIR" ] && [ "$(ls -A $APP_DIR)" ]; then
        log "Creating backup of current deployment..."
        
        BACKUP_NAME="backup-$(date +%Y%m%d-%H%M%S)"
        BACKUP_PATH="$BACKUP_DIR/$BACKUP_NAME"
        
        cp -r "$APP_DIR" "$BACKUP_PATH"
        
        # Keep only last 5 backups
        cd "$BACKUP_DIR"
        ls -t | tail -n +6 | xargs -r rm -rf
        
        log "Backup created at $BACKUP_PATH"
    else
        log "No existing deployment to backup"
    fi
}

# Deploy application
deploy_app() {
    log "Deploying application..."
    
    cd "$APP_DIR"
    
    # Pull latest code (assuming git repository is already cloned)
    if [ -d ".git" ]; then
        log "Pulling latest changes..."
        git pull origin main
    else
        error "Git repository not found. Please clone the repository first."
    fi
    
    # Install dependencies
    log "Installing dependencies..."
    npm ci --production
    
    # Copy production environment file
    if [ -f ".env.production" ]; then
        cp .env.production .env
        log "Production environment file copied"
    else
        warn "No .env.production file found"
    fi
    
    # Build assets if needed
    if [ -f "scripts/minify-assets.js" ]; then
        log "Building and minifying assets..."
        node scripts/minify-assets.js
    fi
    
    # Set proper permissions
    chown -R www-data:www-data "$APP_DIR"
    chmod -R 755 "$APP_DIR"
    
    log "Application deployment completed"
}

# Setup SSL certificates
setup_ssl() {
    log "Setting up SSL certificates..."
    
    SSL_DIR="$APP_DIR/backend/ssl"
    mkdir -p "$SSL_DIR"
    
    if [ ! -f "$SSL_DIR/cert.pem" ] || [ ! -f "$SSL_DIR/key.pem" ]; then
        warn "SSL certificates not found. Generating self-signed certificates..."
        cd "$SSL_DIR"
        node generate-ssl.js
        
        warn "Self-signed certificates generated. For production, replace with certificates from a trusted CA."
    else
        log "SSL certificates found"
    fi
}

# Setup database
setup_database() {
    log "Setting up database..."
    
    cd "$APP_DIR"
    
    # Create database directory
    mkdir -p data/backups
    chown -R www-data:www-data data
    
    # Initialize database if it doesn't exist
    if [ ! -f "data/class_status.db" ]; then
        log "Initializing database..."
        node backend/database/schema.js
        node backend/database/seed.js
    else
        log "Database already exists"
    fi
}

# Configure and start PM2
start_pm2() {
    log "Starting application with PM2..."
    
    cd "$APP_DIR"
    
    # Stop existing processes
    pm2 stop "$APP_NAME" 2>/dev/null || true
    pm2 delete "$APP_NAME" 2>/dev/null || true
    
    # Start application
    pm2 start ecosystem.config.js --env production
    
    # Save PM2 configuration
    pm2 save
    
    # Setup PM2 startup script
    pm2 startup systemd -u www-data --hp /var/www
    
    log "Application started with PM2"
}

# Setup log rotation
setup_logrotate() {
    log "Setting up log rotation..."
    
    cat > "/etc/logrotate.d/$APP_NAME" << EOF
/var/log/$APP_NAME/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    create 644 www-data www-data
    postrotate
        pm2 reloadLogs
    endscript
}
EOF
    
    log "Log rotation configured"
}

# Setup firewall rules
setup_firewall() {
    log "Configuring firewall..."
    
    # Allow HTTP and HTTPS
    ufw allow 80/tcp
    ufw allow 443/tcp
    
    # Allow SSH (be careful with this)
    ufw allow 22/tcp
    
    # Allow application port if different
    if [ "$PORT" != "80" ] && [ "$PORT" != "443" ]; then
        ufw allow "$PORT"/tcp
    fi
    
    log "Firewall configured"
}

# Health check
health_check() {
    log "Performing health check..."
    
    sleep 5  # Wait for application to start
    
    # Check if PM2 process is running
    if pm2 list | grep -q "$APP_NAME.*online"; then
        log "PM2 process is running"
    else
        error "PM2 process is not running"
    fi
    
    # Check if application responds
    PORT=${PORT:-3000}
    if curl -f -s "http://localhost:$PORT" > /dev/null; then
        log "Application is responding"
    else
        warn "Application is not responding on port $PORT"
    fi
    
    log "Health check completed"
}

# Main deployment function
main() {
    log "Starting deployment of $APP_NAME..."
    
    check_permissions
    check_requirements
    setup_directories
    backup_current
    deploy_app
    setup_ssl
    setup_database
    start_pm2
    setup_logrotate
    setup_firewall
    health_check
    
    log "Deployment completed successfully!"
    log "Application is running at: http://localhost:${PORT:-3000}"
    log "Logs can be found at: /var/log/$APP_NAME/"
    log "PM2 status: pm2 status"
    log "PM2 logs: pm2 logs $APP_NAME"
}

# Run main function
main "$@"