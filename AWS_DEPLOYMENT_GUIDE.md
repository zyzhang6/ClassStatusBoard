# AWS Deployment Guide for Class Status Dashboard

This guide provides comprehensive instructions for deploying the Class Status Dashboard to AWS using modern cloud-native practices.

## Architecture Overview

The AWS deployment uses the following services:
- **EC2**: Application hosting with Auto Scaling
- **Application Load Balancer (ALB)**: Load balancing and SSL termination
- **CloudFormation**: Infrastructure as Code
- **CodeDeploy**: Automated application deployment
- **S3**: Backup storage and deployment artifacts
- **CloudWatch**: Monitoring and logging
- **VPC**: Network isolation and security

## Prerequisites

### 1. AWS Account Setup
- AWS account with appropriate permissions
- AWS CLI installed and configured
- EC2 Key Pair created for SSH access

### 2. Local Environment
```bash
# Install AWS CLI
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install

# Configure AWS CLI
aws configure
```

### 3. Required Permissions
Your AWS user/role needs the following permissions:
- CloudFormation: Full access
- EC2: Full access
- IAM: Create/manage roles and policies
- S3: Create/manage buckets
- CodeDeploy: Full access
- CloudWatch: Full access
- Application Load Balancer: Full access

## Quick Deployment

### Option 1: Automated Deployment (Recommended)

```bash
# Clone the repository
git clone <your-repo-url>
cd class-status-dashboard

# Make deployment script executable
chmod +x aws/scripts/deploy-to-aws.sh

# Deploy to AWS
./aws/scripts/deploy-to-aws.sh --key-pair your-key-pair-name --region us-east-1
```

### Option 2: Step-by-Step Deployment

#### Step 1: Configure Parameters
Edit `aws/cloudformation/parameters-production.json`:
```json
[
  {
    "ParameterKey": "Environment",
    "ParameterValue": "production"
  },
  {
    "ParameterKey": "InstanceType",
    "ParameterValue": "t3.micro"
  },
  {
    "ParameterKey": "KeyPairName",
    "ParameterValue": "your-key-pair-name"
  },
  {
    "ParameterKey": "DomainName",
    "ParameterValue": "yourdomain.com"
  },
  {
    "ParameterKey": "SSLCertificateArn",
    "ParameterValue": "arn:aws:acm:region:account:certificate/certificate-id"
  }
]
```

#### Step 2: Deploy Infrastructure
```bash
aws cloudformation deploy \
  --template-file aws/cloudformation/infrastructure.yaml \
  --stack-name class-status-dashboard \
  --parameter-overrides file://aws/cloudformation/parameters-production.json \
  --capabilities CAPABILITY_NAMED_IAM \
  --region us-east-1
```

#### Step 3: Setup CodeDeploy
```bash
# Create CodeDeploy application
aws deploy create-application \
  --application-name class-status-dashboard \
  --compute-platform Server

# Create deployment group (replace service-role-arn with actual ARN)
aws deploy create-deployment-group \
  --application-name class-status-dashboard \
  --deployment-group-name production \
  --service-role-arn arn:aws:iam::account:role/CodeDeployServiceRole \
  --auto-scaling-groups class-status-dashboard-asg
```

#### Step 4: Deploy Application
```bash
# Package application
zip -r app-deployment.zip . -x "*.git*" "node_modules/*" "*.log"

# Upload to S3
aws s3 cp app-deployment.zip s3://your-deployment-bucket/

# Deploy with CodeDeploy
aws deploy create-deployment \
  --application-name class-status-dashboard \
  --deployment-group-name production \
  --s3-location bucket=your-deployment-bucket,key=app-deployment.zip,bundleType=zip
```

## Configuration

### Environment Variables

Create `.env.production` file:
```bash
NODE_ENV=production
PORT=3000
JWT_SECRET=your-super-secure-jwt-secret-change-this
DB_PATH=/var/www/class-status-dashboard/data/class_status.db
DB_BACKUP_PATH=/var/www/class-status-dashboard/data/backups/
CORS_ORIGIN=https://yourdomain.com
LOG_LEVEL=info
LOG_FILE_PATH=/var/log/class-status-dashboard/
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
AWS_REGION=us-east-1
S3_BUCKET_NAME=your-s3-bucket-name
CLOUDWATCH_ENABLED=true
```

### SSL Certificate Setup

#### Option 1: AWS Certificate Manager (Recommended)
```bash
# Request certificate
aws acm request-certificate \
  --domain-name yourdomain.com \
  --subject-alternative-names www.yourdomain.com \
  --validation-method DNS \
  --region us-east-1

# Get certificate ARN and update parameters file
aws acm list-certificates --region us-east-1
```

#### Option 2: Let's Encrypt (Manual)
```bash
# SSH to EC2 instance
ssh -i your-key.pem ec2-user@your-instance-ip

# Install certbot
sudo yum install -y certbot python3-certbot-nginx

# Get certificate
sudo certbot --nginx -d yourdomain.com
```

## Monitoring and Logging

### CloudWatch Setup
The deployment automatically configures:
- Application logs: `/aws/ec2/class-status-dashboard/application`
- Nginx logs: `/aws/ec2/class-status-dashboard/nginx`
- System metrics: CPU, Memory, Disk usage
- Custom metrics: Application health, response times

### Setup Monitoring (Optional)
```bash
# SSH to EC2 instance
ssh -i your-key.pem ec2-user@your-instance-ip

# Run monitoring setup
sudo /var/www/class-status-dashboard/aws/scripts/setup-monitoring.sh
```

### CloudWatch Dashboard
Access your dashboard at:
`https://console.aws.amazon.com/cloudwatch/home?region=us-east-1#dashboards:name=ClassStatusDashboard`

## Scaling and High Availability

### Auto Scaling Configuration
The deployment includes:
- Minimum instances: 1
- Maximum instances: 3
- Health checks via ALB
- Automatic replacement of unhealthy instances

### Database Backup Strategy
```bash
# Automated backups to S3 (add to crontab)
0 2 * * * aws s3 cp /var/www/class-status-dashboard/data/class_status.db s3://your-bucket/backups/backup-$(date +\%Y\%m\%d).db
```

## Maintenance and Updates

### Application Updates
```bash
# Using the deployment script
./aws/scripts/deploy-to-aws.sh --key-pair your-key-pair-name

# Or manual CodeDeploy
aws deploy create-deployment \
  --application-name class-status-dashboard \
  --deployment-group-name production \
  --s3-location bucket=your-bucket,key=new-version.zip,bundleType=zip
```

### Infrastructure Updates
```bash
# Update CloudFormation stack
aws cloudformation deploy \
  --template-file aws/cloudformation/infrastructure.yaml \
  --stack-name class-status-dashboard \
  --parameter-overrides file://aws/cloudformation/parameters-production.json \
  --capabilities CAPABILITY_NAMED_IAM
```

### Rolling Updates
The Auto Scaling Group is configured for rolling updates:
- Minimum instances in service: 1
- Maximum batch size: 1
- Health check grace period: 5 minutes

## Security Best Practices

### Network Security
- VPC with public/private subnets
- Security groups with minimal required access
- ALB in public subnets, EC2 in private subnets (optional)

### Application Security
- SSL/TLS termination at ALB
- Security headers via Helmet.js
- Rate limiting
- CORS configuration
- JWT token authentication

### Access Control
- IAM roles with least privilege
- EC2 instances use IAM roles (no hardcoded credentials)
- S3 bucket policies for backup access

## Troubleshooting

### Common Issues

#### Deployment Fails
```bash
# Check CodeDeploy logs
aws logs get-log-events \
  --log-group-name /aws/codedeploy/class-status-dashboard \
  --log-stream-name <stream-name>

# SSH to instance and check logs
ssh -i your-key.pem ec2-user@instance-ip
sudo tail -f /var/log/codedeploy-agent/codedeploy-agent.log
```

#### Application Not Responding
```bash
# Check application status
pm2 status
pm2 logs

# Check nginx status
sudo systemctl status nginx
sudo nginx -t

# Check health endpoint
curl http://localhost:3000/api/health
```

#### High CPU/Memory Usage
```bash
# Check system resources
htop
free -h
df -h

# Check PM2 processes
pm2 monit

# Scale up instance type if needed
aws cloudformation update-stack \
  --stack-name class-status-dashboard \
  --use-previous-template \
  --parameters ParameterKey=InstanceType,ParameterValue=t3.small
```

### Log Locations
- Application logs: `/var/log/class-status-dashboard/`
- PM2 logs: `/home/ec2-user/.pm2/logs/`
- Nginx logs: `/var/log/nginx/`
- CodeDeploy logs: `/var/log/codedeploy-agent/`
- CloudWatch agent logs: `/opt/aws/amazon-cloudwatch-agent/logs/`

## Cost Optimization

### Instance Sizing
- Start with t3.micro for low traffic
- Monitor CloudWatch metrics
- Scale up/down based on usage

### Reserved Instances
For production workloads, consider:
- 1-year or 3-year Reserved Instances
- Savings Plans for flexible compute usage

### S3 Storage Classes
- Use S3 Standard for active backups
- Transition old backups to S3 IA or Glacier

## Disaster Recovery

### Backup Strategy
1. **Database**: Daily automated backups to S3
2. **Application**: Code in Git repository
3. **Configuration**: Infrastructure as Code in CloudFormation

### Recovery Procedure
1. Deploy infrastructure in new region
2. Restore database from S3 backup
3. Deploy latest application version
4. Update DNS to point to new region

## Support and Monitoring

### Health Checks
- ALB health check: `/api/health`
- Custom CloudWatch metrics
- Application performance monitoring

### Alerting
Set up CloudWatch alarms for:
- High CPU usage (>80%)
- High memory usage (>80%)
- Application health check failures
- High error rates

### Contact Information
- AWS Support: Use AWS Support Center
- Application Issues: Check CloudWatch logs and metrics
- Infrastructure Issues: Review CloudFormation events

## Cost Estimation

### Monthly Costs (us-east-1, approximate)
- t3.micro EC2 instance: $8.50
- Application Load Balancer: $16.20
- S3 storage (10GB): $0.23
- CloudWatch logs (5GB): $2.50
- Data transfer: Variable

**Total estimated monthly cost: ~$27-35**

*Note: Costs may vary based on usage, region, and AWS pricing changes.*