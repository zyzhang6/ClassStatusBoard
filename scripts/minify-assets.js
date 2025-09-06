#!/usr/bin/env node

/**
 * Simple asset minification script
 * Minifies CSS and JavaScript files for production
 */

const fs = require('fs');
const path = require('path');

// Simple CSS minifier
function minifyCSS(css) {
  return css
    // Remove comments
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // Remove unnecessary whitespace
    .replace(/\s+/g, ' ')
    // Remove whitespace around certain characters
    .replace(/\s*([{}:;,>+~])\s*/g, '$1')
    // Remove trailing semicolons
    .replace(/;}/g, '}')
    // Remove leading/trailing whitespace
    .trim();
}

// Simple JavaScript minifier (basic)
function minifyJS(js) {
  return js
    // Remove single-line comments (but preserve URLs)
    .replace(/\/\/(?![^\n]*https?:)[^\n]*/g, '')
    // Remove multi-line comments
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // Remove unnecessary whitespace (preserve strings)
    .replace(/\s+/g, ' ')
    // Remove whitespace around operators and punctuation
    .replace(/\s*([{}();,=+\-*/<>!&|])\s*/g, '$1')
    // Remove leading/trailing whitespace
    .trim();
}

// Process files
function processFiles() {
  const frontendDir = path.join(__dirname, '../frontend');
  const cssDir = path.join(frontendDir, 'css');
  const jsDir = path.join(frontendDir, 'js');
  
  console.log('Starting asset minification...');
  
  // Process CSS files
  if (fs.existsSync(cssDir)) {
    const cssFiles = fs.readdirSync(cssDir).filter(file => 
      file.endsWith('.css') && !file.endsWith('.min.css')
    );
    
    cssFiles.forEach(file => {
      const filePath = path.join(cssDir, file);
      const content = fs.readFileSync(filePath, 'utf8');
      const minified = minifyCSS(content);
      
      const minFileName = file.replace('.css', '.min.css');
      const minFilePath = path.join(cssDir, minFileName);
      
      fs.writeFileSync(minFilePath, minified);
      
      const originalSize = Buffer.byteLength(content, 'utf8');
      const minifiedSize = Buffer.byteLength(minified, 'utf8');
      const savings = ((originalSize - minifiedSize) / originalSize * 100).toFixed(1);
      
      console.log(`✓ ${file} -> ${minFileName} (${savings}% smaller)`);
    });
  }
  
  // Process JavaScript files
  function processJSDirectory(dir) {
    if (!fs.existsSync(dir)) return;
    
    const items = fs.readdirSync(dir);
    
    items.forEach(item => {
      const itemPath = path.join(dir, item);
      const stat = fs.statSync(itemPath);
      
      if (stat.isDirectory()) {
        processJSDirectory(itemPath);
      } else if (item.endsWith('.js') && !item.endsWith('.min.js')) {
        const content = fs.readFileSync(itemPath, 'utf8');
        const minified = minifyJS(content);
        
        const minFileName = item.replace('.js', '.min.js');
        const minFilePath = path.join(dir, minFileName);
        
        fs.writeFileSync(minFilePath, minified);
        
        const originalSize = Buffer.byteLength(content, 'utf8');
        const minifiedSize = Buffer.byteLength(minified, 'utf8');
        const savings = ((originalSize - minifiedSize) / originalSize * 100).toFixed(1);
        
        const relativePath = path.relative(frontendDir, itemPath);
        const relativeMinPath = path.relative(frontendDir, minFilePath);
        
        console.log(`✓ ${relativePath} -> ${relativeMinPath} (${savings}% smaller)`);
      }
    });
  }
  
  processJSDirectory(jsDir);
  
  console.log('Asset minification completed!');
  console.log('\nTo use minified assets in production:');
  console.log('1. Update HTML files to reference .min.css and .min.js files');
  console.log('2. Set NODE_ENV=production');
  console.log('3. Consider using a proper build tool like webpack for more advanced optimization');
}

// Create production HTML files with minified assets
function createProductionHTML() {
  const frontendDir = path.join(__dirname, '../frontend');
  const htmlFiles = ['index.html', 'coach.html'];
  
  htmlFiles.forEach(file => {
    const filePath = path.join(frontendDir, file);
    
    if (fs.existsSync(filePath)) {
      let content = fs.readFileSync(filePath, 'utf8');
      
      // Replace CSS references
      content = content.replace(/href="([^"]*\.css)"/g, (match, cssPath) => {
        if (!cssPath.includes('.min.')) {
          const minPath = cssPath.replace('.css', '.min.css');
          return `href="${minPath}"`;
        }
        return match;
      });
      
      // Replace JS references
      content = content.replace(/src="([^"]*\.js)"/g, (match, jsPath) => {
        if (!jsPath.includes('.min.') && !jsPath.includes('socket.io')) {
          const minPath = jsPath.replace('.js', '.min.js');
          return `src="${minPath}"`;
        }
        return match;
      });
      
      const prodFileName = file.replace('.html', '.prod.html');
      const prodFilePath = path.join(frontendDir, prodFileName);
      
      fs.writeFileSync(prodFilePath, content);
      
      console.log(`✓ Created production HTML: ${prodFileName}`);
    }
  });
}

// Run the script
if (require.main === module) {
  try {
    processFiles();
    createProductionHTML();
  } catch (error) {
    console.error('Error during minification:', error);
    process.exit(1);
  }
}