🚀 Complete Access Information for Class Status Dashboard
🌐 Application URLs
Main Application
Parent Dashboard: http://ec2-23-20-255-220.compute-1.amazonaws.com
Coach Dashboard: http://ec2-23-20-255-220.compute-1.amazonaws.com/coach.html
API Endpoints
Health Check: http://ec2-23-20-255-220.compute-1.amazonaws.com/api/health
Status Data: http://ec2-23-20-255-220.compute-1.amazonaws.com/api/status
Login API: http://ec2-23-20-255-220.compute-1.amazonaws.com/api/auth/login
🔐 Login Credentials
Coach Accounts (for Coach Dashboard)
Admin Account
Username: admin
Password: admin123
Access: Full administrative access
Coach Account 1
Username: coach1
Password: coach123
Access: Coach-level access
Coach Account 2
Username: coach2
Password: coach456
Access: Coach-level access
🖥️ Server Access
SSH Access
Command: ssh -i class-status-dashboard-key.pem ec2-user@23.20.255.220
IP Address: 23.20.255.220
Instance ID: i-059c0e1e552cda670
Key File: class-status-dashboard-key.pem (in your local directory)
AWS Details
Region: us-east-1
Stack Name: class-status-dashboard
Instance Type: t3.micro
📱 How to Use Each URL
1. Parent Dashboard (Public View)
URL: http://ec2-23-20-255-220.compute-1.amazonaws.com
Purpose: View-only dashboard for parents to see class statuses
No Login Required: Open to public viewing
2. Coach Dashboard (Login Required)
URL: http://ec2-23-20-255-220.compute-1.amazonaws.com/coach.html
Purpose: Coaches can update class statuses in real-time
Login Required: Use any of the coach credentials above
Features:
Update class status (active/cancelled)
Real-time status management
View all locations and time slots
3. API Endpoints (For Development/Testing)
Health Check: Monitor application health
Status API: Get JSON data of all class statuses
Login API: Authenticate coaches programmatically
🎯 Quick Start Guide
For Parents:
Go to: http://ec2-23-20-255-220.compute-1.amazonaws.com
View current class statuses across all locations
For Coaches:
Go to: http://ec2-23-20-255-220.compute-1.amazonaws.com/coach.html
Login with: admin / admin123 (or other coach credentials)
Click on any class status to update it
Changes are saved automatically
For Administrators:
SSH Access: ssh -i class-status-dashboard-key.pem ec2-user@23.20.255.220
PM2 Status: pm2 status
View Logs: pm2 logs
Restart App: pm2 restart all
📊 Current Data
5 Locations: Location A, B, C, D, E
4 Time Slots: 9am, 10am, 11am, 12pm
Total Classes: 20 class sessions
Status Options: Active, Cancelled
🔒 Security Notes
Keep class-status-dashboard-key.pem file secure
Change default passwords in production
Parent dashboard is public (no login required)
Coach dashboard requires authentication
Your Class Status Dashboard is fully deployed and ready to use! 🎉