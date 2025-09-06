#!/bin/bash

# AWS Deployment Script for Class Status Dashboard
# This script deploys the application to AWS using CloudFormation and CodeDeploy

set -e

# Configuration
STACK_NAME="class-status-dashboard"
REGION="us-east-1"
ENVIRONMENT="production"
INSTANCE_TYPE="t3.micro"
APP_NAME="class-status-dashboard"
DEPLOYMENT_GROUP="production"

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

# Check prerequisites
check_prerequisites() {
    log "Checking prerequisites..."
    
    # Check AWS CLI
    if ! command -v aws &> /dev/null; then
        error "AWS CLI is not installed. Please install it first."
    fi
    
    # Check AWS credentials
    if ! aws sts get-caller-identity &> /dev/null; then
        error "AWS credentials not configured. Run 'aws configure' first."
    fi
    
    # Check if key pair exists
    if [ -z "$KEY_PAIR_NAME" ]; then
        warn "KEY_PAIR_NAME not set. You'll need to specify it when deploying."
    fi
    
    log "Prerequisites check passed"
}

# Create S3 bucket for deployment artifacts
create_deployment_bucket() {
    local bucket_name="$STACK_NAME-deployments-$(aws sts get-caller-identity --query Account --output text)-$REGION"
    
    log "Creating deployment bucket: $bucket_name"
    
    if ! aws s3 ls "s3://$bucket_name" &> /dev/null; then
        aws s3 mb "s3://$bucket_name" --region "$REGION"
        
        # Enable versioning
        aws s3api put-bucket-versioning \
            --bucket "$bucket_name" \
            --versioning-configuration Status=Enabled
        
        log "Deployment bucket created: $bucket_name"
    else
        log "Deployment bucket already exists: $bucket_name"
    fi
    
    echo "$bucket_name"
}

# Package and upload application
package_application() {
    local bucket_name=$1
    local timestamp=$(date +%Y%m%d-%H%M%S)
    local package_name="$APP_NAME-$timestamp.zip"
    
    log "Packaging application..."
    
    # Create temporary directory
    local temp_dir=$(mktemp -d)
    local app_dir="$temp_dir/$APP_NAME"
    
    # Copy application files
    mkdir -p "$app_dir"
    cp -r backend "$app_dir/"
    cp -r frontend "$app_dir/"
    cp -r config "$app_dir/"
    cp -r scripts "$app_dir/"
    cp package.json "$app_dir/"
    cp ecosystem.config.js "$app_dir/"
    cp .env.production "$app_dir/.env"
    
    # Copy AWS-specific files
    cp -r aws "$app_dir/"
    
    # Create appspec.yml for CodeDeploy
    cat > "$app_dir/appspec.yml" << 'EOF'
version: 0.0
os: linux
files:
  - source: /
    destination: /var/www/class-status-dashboard
    overwrite: yes
permissions:
  - object: /var/www/class-status-dashboard
    owner: ec2-user
    group: ec2-user
    mode: 755
    type:
      - directory
      - file
hooks:
  BeforeInstall:
    - location: aws/scripts/before-install.sh
      timeout: 300
      runas: root
  ApplicationStart:
    - location: aws/scripts/application-start.sh
      timeout: 300
      runas: ec2-user
  ApplicationStop:
    - location: aws/scripts/application-stop.sh
      timeout: 300
      runas: ec2-user
  ValidateService:
    - location: aws/scripts/validate-service.sh
      timeout: 300
      runas: ec2-user
EOF
    
    # Create deployment package
    cd "$temp_dir"
    zip -r "$package_name" "$APP_NAME"
    
    # Upload to S3
    aws s3 cp "$package_name" "s3://$bucket_name/packages/$package_name" > /dev/null
    
    # Cleanup
    rm -rf "$temp_dir"
    
    log "Application packaged and uploaded: s3://$bucket_name/packages/$package_name"
    echo "$package_name"
}

# Deploy CloudFormation stack
deploy_infrastructure() {
    log "Deploying infrastructure with CloudFormation..."
    
    local template_file="aws/cloudformation/infrastructure.yaml"
    local parameters_file="aws/cloudformation/parameters-$ENVIRONMENT.json"
    
    # Create parameters file if it doesn't exist
    if [ ! -f "$parameters_file" ]; then
        cat > "$parameters_file" << EOF
[
  {
    "ParameterKey": "Environment",
    "ParameterValue": "$ENVIRONMENT"
  },
  {
    "ParameterKey": "InstanceType",
    "ParameterValue": "$INSTANCE_TYPE"
  },
  {
    "ParameterKey": "KeyPairName",
    "ParameterValue": "${KEY_PAIR_NAME:-default-key}"
  }
]
EOF
        warn "Created default parameters file: $parameters_file"
        warn "Please update it with your specific values before deploying."
    fi
    
    # Deploy stack
    aws cloudformation deploy \
        --template-file "$template_file" \
        --stack-name "$STACK_NAME" \
        --parameter-overrides file://"$parameters_file" \
        --capabilities CAPABILITY_NAMED_IAM \
        --region "$REGION" \
        --tags Environment="$ENVIRONMENT" Application="$APP_NAME"
    
    log "Infrastructure deployment completed"
}

# Create CodeDeploy application and deployment group
setup_codedeploy() {
    log "Setting up CodeDeploy..."
    
    # Create application
    if ! aws deploy get-application --application-name "$APP_NAME" --region "$REGION" &> /dev/null; then
        aws deploy create-application \
            --application-name "$APP_NAME" \
            --compute-platform Server \
            --region "$REGION"
        log "CodeDeploy application created: $APP_NAME"
    else
        log "CodeDeploy application already exists: $APP_NAME"
    fi
    
    # Get service role ARN
    local service_role_arn=$(aws iam get-role --role-name CodeDeployServiceRole --query 'Role.Arn' --output text 2>/dev/null || echo "")
    
    if [ -z "$service_role_arn" ]; then
        # Create CodeDeploy service role
        aws iam create-role \
            --role-name CodeDeployServiceRole \
            --assume-role-policy-document '{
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
            }'
        
        aws iam attach-role-policy \
            --role-name CodeDeployServiceRole \
            --policy-arn arn:aws:iam::aws:policy/service-role/AWSCodeDeployRole
        
        service_role_arn=$(aws iam get-role --role-name CodeDeployServiceRole --query 'Role.Arn' --output text)
        log "CodeDeploy service role created"
    fi
    
    # Create deployment group
    if ! aws deploy get-deployment-group \
        --application-name "$APP_NAME" \
        --deployment-group-name "$DEPLOYMENT_GROUP" \
        --region "$REGION" &> /dev/null; then
        
        aws deploy create-deployment-group \
            --application-name "$APP_NAME" \
            --deployment-group-name "$DEPLOYMENT_GROUP" \
            --service-role-arn "$service_role_arn" \
            --auto-scaling-groups "$STACK_NAME-asg" \
            --region "$REGION"
        
        log "CodeDeploy deployment group created: $DEPLOYMENT_GROUP"
    else
        log "CodeDeploy deployment group already exists: $DEPLOYMENT_GROUP"
    fi
}

# Deploy application using CodeDeploy
deploy_application() {
    local bucket_name=$1
    local package_name=$2
    
    log "Deploying application with CodeDeploy..."
    
    local deployment_id=$(aws deploy create-deployment \
        --application-name "$APP_NAME" \
        --deployment-group-name "$DEPLOYMENT_GROUP" \
        --s3-location bucket="$bucket_name",key="packages/$package_name",bundleType=zip \
        --region "$REGION" \
        --query 'deploymentId' \
        --output text)
    
    log "Deployment started with ID: $deployment_id"
    
    # Wait for deployment to complete
    log "Waiting for deployment to complete..."
    aws deploy wait deployment-successful \
        --deployment-id "$deployment_id" \
        --region "$REGION"
    
    log "Application deployment completed successfully"
}

# Get deployment information
get_deployment_info() {
    log "Getting deployment information..."
    
    # Get load balancer DNS
    local lb_dns=$(aws cloudformation describe-stacks \
        --stack-name "$STACK_NAME" \
        --region "$REGION" \
        --query 'Stacks[0].Outputs[?OutputKey==`LoadBalancerDNS`].OutputValue' \
        --output text)
    
    # Get S3 bucket name
    local s3_bucket=$(aws cloudformation describe-stacks \
        --stack-name "$STACK_NAME" \
        --region "$REGION" \
        --query 'Stacks[0].Outputs[?OutputKey==`S3BucketName`].OutputValue' \
        --output text)
    
    echo ""
    echo "========================================="
    echo "         DEPLOYMENT COMPLETED"
    echo "========================================="
    echo "Application URL: https://$lb_dns"
    echo "Health Check: https://$lb_dns/api/health"
    echo "S3 Bucket: $s3_bucket"
    echo "Region: $REGION"
    echo "Environment: $ENVIRONMENT"
    echo "========================================="
    echo ""
}

# Health check
health_check() {
    local lb_dns=$1
    local max_attempts=30
    local attempt=1
    
    log "Performing health check..."
    
    while [ $attempt -le $max_attempts ]; do
        if curl -f -s "https://$lb_dns/api/health" > /dev/null 2>&1; then
            log "Health check passed!"
            return 0
        fi
        
        info "Health check attempt $attempt/$max_attempts failed, retrying in 10 seconds..."
        sleep 10
        ((attempt++))
    done
    
    error "Health check failed after $max_attempts attempts"
}

# Main deployment function
main() {
    log "Starting AWS deployment for $APP_NAME..."
    
    # Parse command line arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --region)
                REGION="$2"
                shift 2
                ;;
            --environment)
                ENVIRONMENT="$2"
                shift 2
                ;;
            --instance-type)
                INSTANCE_TYPE="$2"
                shift 2
                ;;
            --key-pair)
                KEY_PAIR_NAME="$2"
                shift 2
                ;;
            --stack-name)
                STACK_NAME="$2"
                shift 2
                ;;
            --help)
                echo "Usage: $0 [OPTIONS]"
                echo "Options:"
                echo "  --region REGION           AWS region (default: us-east-1)"
                echo "  --environment ENV         Environment name (default: production)"
                echo "  --instance-type TYPE      EC2 instance type (default: t3.micro)"
                echo "  --key-pair NAME           EC2 key pair name"
                echo "  --stack-name NAME         CloudFormation stack name"
                echo "  --help                    Show this help message"
                exit 0
                ;;
            *)
                error "Unknown option: $1"
                ;;
        esac
    done
    
    check_prerequisites
    
    # Create deployment bucket
    local bucket_name=$(create_deployment_bucket)
    
    # Package application
    local package_name=$(package_application "$bucket_name")
    
    # Deploy infrastructure
    deploy_infrastructure
    
    # Setup CodeDeploy
    setup_codedeploy
    
    # Deploy application
    deploy_application "$bucket_name" "$package_name"
    
    # Get deployment info
    get_deployment_info
    
    # Health check
    local lb_dns=$(aws cloudformation describe-stacks \
        --stack-name "$STACK_NAME" \
        --region "$REGION" \
        --query 'Stacks[0].Outputs[?OutputKey==`LoadBalancerDNS`].OutputValue' \
        --output text)
    
    health_check "$lb_dns"
    
    log "AWS deployment completed successfully!"
}

# Run main function
main "$@"