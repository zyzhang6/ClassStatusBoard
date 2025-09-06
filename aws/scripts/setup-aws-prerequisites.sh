#!/bin/bash

# AWS Prerequisites Setup Script
# This script helps set up the necessary AWS resources before deployment

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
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

info() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')] INFO: $1${NC}"
}

# Configuration
REGION="us-east-1"
KEY_PAIR_NAME="class-status-dashboard-key"
DOMAIN_NAME=""

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --region)
            REGION="$2"
            shift 2
            ;;
        --key-pair-name)
            KEY_PAIR_NAME="$2"
            shift 2
            ;;
        --domain)
            DOMAIN_NAME="$2"
            shift 2
            ;;
        --help)
            echo "Usage: $0 [OPTIONS]"
            echo "Options:"
            echo "  --region REGION           AWS region (default: us-east-1)"
            echo "  --key-pair-name NAME      EC2 key pair name (default: class-status-dashboard-key)"
            echo "  --domain DOMAIN           Domain name for SSL certificate (optional)"
            echo "  --help                    Show this help message"
            exit 0
            ;;
        *)
            error "Unknown option: $1"
            ;;
    esac
done

log "Setting up AWS prerequisites for Class Status Dashboard deployment..."

# Check AWS CLI
if ! command -v aws &> /dev/null; then
    error "AWS CLI is not installed. Please install it first."
fi

# Check AWS credentials
if ! aws sts get-caller-identity &> /dev/null; then
    error "AWS credentials not configured. Run 'aws configure' first."
fi

# Get AWS account info
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
CURRENT_REGION=$(aws configure get region || echo "us-east-1")

log "AWS Account ID: $ACCOUNT_ID"
log "Current Region: $CURRENT_REGION"
log "Target Region: $REGION"

# Create EC2 Key Pair if it doesn't exist
log "Checking EC2 Key Pair..."
if ! aws ec2 describe-key-pairs --key-names "$KEY_PAIR_NAME" --region "$REGION" &> /dev/null; then
    log "Creating EC2 Key Pair: $KEY_PAIR_NAME"
    
    # Create key pair and save private key
    aws ec2 create-key-pair \
        --key-name "$KEY_PAIR_NAME" \
        --region "$REGION" \
        --query 'KeyMaterial' \
        --output text > "${KEY_PAIR_NAME}.pem"
    
    # Set proper permissions
    chmod 400 "${KEY_PAIR_NAME}.pem"
    
    log "Key pair created and saved as ${KEY_PAIR_NAME}.pem"
    warn "Keep this private key file secure! You'll need it to SSH to your instances."
else
    log "Key pair $KEY_PAIR_NAME already exists"
fi

# Create CodeDeploy service role
log "Setting up CodeDeploy service role..."
ROLE_NAME="CodeDeployServiceRole"

if ! aws iam get-role --role-name "$ROLE_NAME" &> /dev/null; then
    log "Creating CodeDeploy service role..."
    
    # Create trust policy
    cat > /tmp/codedeploy-trust-policy.json << 'EOF'
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Principal": {
                "Service": "codedeploy.amazonaws.com"
            },
            "Action": "sts:AssumeRole"
        }
    ]
}
EOF
    
    # Create role
    aws iam create-role \
        --role-name "$ROLE_NAME" \
        --assume-role-policy-document file:///tmp/codedeploy-trust-policy.json
    
    # Attach policy
    aws iam attach-role-policy \
        --role-name "$ROLE_NAME" \
        --policy-arn arn:aws:iam::aws:policy/service-role/AWSCodeDeployRole
    
    log "CodeDeploy service role created"
    rm /tmp/codedeploy-trust-policy.json
else
    log "CodeDeploy service role already exists"
fi

# Request SSL certificate if domain is provided
if [ -n "$DOMAIN_NAME" ]; then
    log "Requesting SSL certificate for domain: $DOMAIN_NAME"
    
    CERT_ARN=$(aws acm request-certificate \
        --domain-name "$DOMAIN_NAME" \
        --subject-alternative-names "www.$DOMAIN_NAME" \
        --validation-method DNS \
        --region "$REGION" \
        --query 'CertificateArn' \
        --output text)
    
    log "SSL certificate requested with ARN: $CERT_ARN"
    warn "You need to validate the certificate by adding DNS records."
    warn "Check the AWS Certificate Manager console for validation instructions."
    
    # Update parameters file with certificate ARN
    if [ -f "aws/cloudformation/parameters-production.json" ]; then
        # Update the certificate ARN in the parameters file
        sed -i.bak "s/\"ParameterValue\": \"\"/\"ParameterValue\": \"$CERT_ARN\"/" aws/cloudformation/parameters-production.json
        log "Updated parameters file with certificate ARN"
    fi
else
    log "No domain provided, skipping SSL certificate request"
fi

# Create S3 bucket for deployment artifacts
BUCKET_NAME="class-status-dashboard-deployments-$ACCOUNT_ID-$REGION"
log "Creating S3 bucket for deployments: $BUCKET_NAME"

if ! aws s3 ls "s3://$BUCKET_NAME" &> /dev/null; then
    if [ "$REGION" = "us-east-1" ]; then
        aws s3 mb "s3://$BUCKET_NAME"
    else
        aws s3 mb "s3://$BUCKET_NAME" --region "$REGION"
    fi
    
    # Enable versioning
    aws s3api put-bucket-versioning \
        --bucket "$BUCKET_NAME" \
        --versioning-configuration Status=Enabled
    
    # Set lifecycle policy
    cat > /tmp/lifecycle-policy.json << 'EOF'
{
    "Rules": [
        {
            "ID": "DeleteOldVersions",
            "Status": "Enabled",
            "Filter": {
                "Prefix": "packages/"
            },
            "NoncurrentVersionExpiration": {
                "NoncurrentDays": 30
            }
        }
    ]
}
EOF
    
    aws s3api put-bucket-lifecycle-configuration \
        --bucket "$BUCKET_NAME" \
        --lifecycle-configuration file:///tmp/lifecycle-policy.json
    
    log "S3 bucket created with versioning and lifecycle policy"
    rm /tmp/lifecycle-policy.json
else
    log "S3 bucket already exists: $BUCKET_NAME"
fi

# Update parameters file with key pair name
if [ -f "aws/cloudformation/parameters-production.json" ]; then
    sed -i.bak "s/\"your-key-pair-name\"/\"$KEY_PAIR_NAME\"/" aws/cloudformation/parameters-production.json
    log "Updated parameters file with key pair name"
fi

# Create deployment configuration summary
log "Creating deployment summary..."
cat > deployment-summary.txt << EOF
AWS Deployment Prerequisites Setup Complete
==========================================

Account ID: $ACCOUNT_ID
Region: $REGION
Key Pair: $KEY_PAIR_NAME
Private Key File: ${KEY_PAIR_NAME}.pem
Deployment Bucket: $BUCKET_NAME
CodeDeploy Role: $ROLE_NAME

EOF

if [ -n "$DOMAIN_NAME" ]; then
    cat >> deployment-summary.txt << EOF
Domain: $DOMAIN_NAME
SSL Certificate ARN: $CERT_ARN
Note: Validate the SSL certificate in AWS Certificate Manager console

EOF
fi

cat >> deployment-summary.txt << EOF
Next Steps:
1. Validate SSL certificate (if requested)
2. Review and update aws/cloudformation/parameters-production.json
3. Run deployment: ./aws/scripts/deploy-to-aws.sh --key-pair $KEY_PAIR_NAME --region $REGION

Files Created/Updated:
- ${KEY_PAIR_NAME}.pem (keep secure!)
- aws/cloudformation/parameters-production.json
- deployment-summary.txt

Security Notes:
- Keep the private key file (${KEY_PAIR_NAME}.pem) secure
- The key file has been set to 400 permissions
- Do not commit the private key to version control
EOF

echo ""
echo "========================================="
echo "         PREREQUISITES SETUP COMPLETE"
echo "========================================="
cat deployment-summary.txt
echo "========================================="
echo ""

log "AWS prerequisites setup completed successfully!"
log "Review the deployment-summary.txt file for next steps."