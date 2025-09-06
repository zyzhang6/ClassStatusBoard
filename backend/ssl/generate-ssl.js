const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

/**
 * Generate self-signed SSL certificates for development/testing
 * For production, use certificates from a trusted CA
 */
const generateSelfSignedCertificate = () => {
  const sslDir = path.join(__dirname);
  const certPath = path.join(sslDir, 'cert.pem');
  const keyPath = path.join(sslDir, 'key.pem');
  
  // Check if certificates already exist
  if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
    console.log('SSL certificates already exist');
    return;
  }
  
  try {
    // Generate private key
    execSync(`openssl genrsa -out ${keyPath} 2048`, { stdio: 'inherit' });
    
    // Generate certificate
    const opensslCommand = `openssl req -new -x509 -key ${keyPath} -out ${certPath} -days 365 -subj "/C=US/ST=State/L=City/O=Organization/CN=localhost"`;
    execSync(opensslCommand, { stdio: 'inherit' });
    
    console.log('Self-signed SSL certificates generated successfully');
    console.log(`Certificate: ${certPath}`);
    console.log(`Private Key: ${keyPath}`);
    console.log('\nWARNING: These are self-signed certificates for development only!');
    console.log('For production, use certificates from a trusted Certificate Authority.');
    
  } catch (error) {
    console.error('Error generating SSL certificates:', error.message);
    console.log('\nTo generate SSL certificates manually, run:');
    console.log(`openssl genrsa -out ${keyPath} 2048`);
    console.log(`openssl req -new -x509 -key ${keyPath} -out ${certPath} -days 365`);
  }
};

// Create SSL directory if it doesn't exist
if (!fs.existsSync(__dirname)) {
  fs.mkdirSync(__dirname, { recursive: true });
}

// Generate certificates if running directly
if (require.main === module) {
  generateSelfSignedCertificate();
}

module.exports = { generateSelfSignedCertificate };