const CoachRepository = require('./database/coachRepository');
const { generateToken, verifyToken } = require('./utils/jwtUtils');

/**
 * Test script for authentication system
 */
async function testAuthentication() {
  console.log('Testing Authentication System...\n');
  
  const coachRepo = new CoachRepository();
  
  try {
    await coachRepo.initialize();
    
    // Test 1: Create a test coach
    console.log('1. Testing coach creation...');
    try {
      const testCoach = await coachRepo.createCoach('testcoach', 'testpass123');
      console.log('✓ Coach created successfully:', testCoach);
    } catch (error) {
      if (error.name === 'ValidationError') {
        console.log('- Test coach already exists, continuing...');
      } else {
        throw error;
      }
    }
    
    // Test 2: Verify password
    console.log('\n2. Testing password verification...');
    const validCoach = await coachRepo.verifyPassword('testcoach', 'testpass123');
    if (validCoach) {
      console.log('✓ Valid password verification successful:', validCoach);
    } else {
      console.log('✗ Valid password verification failed');
    }
    
    const invalidCoach = await coachRepo.verifyPassword('testcoach', 'wrongpassword');
    if (!invalidCoach) {
      console.log('✓ Invalid password correctly rejected');
    } else {
      console.log('✗ Invalid password incorrectly accepted');
    }
    
    // Test 3: JWT token generation and verification
    console.log('\n3. Testing JWT token operations...');
    if (validCoach) {
      const token = generateToken(validCoach);
      console.log('✓ Token generated:', token.substring(0, 50) + '...');
      
      try {
        const decoded = verifyToken(token);
        console.log('✓ Token verification successful:', {
          id: decoded.id,
          username: decoded.username,
          type: decoded.type
        });
      } catch (error) {
        console.log('✗ Token verification failed:', error.message);
      }
    }
    
    // Test 4: Find coach by ID
    console.log('\n4. Testing coach lookup by ID...');
    if (validCoach) {
      const foundCoach = await coachRepo.findById(validCoach.id);
      if (foundCoach && foundCoach.username === validCoach.username) {
        console.log('✓ Coach lookup by ID successful:', foundCoach);
      } else {
        console.log('✗ Coach lookup by ID failed');
      }
    }
    
    // Test 5: List all coaches
    console.log('\n5. Testing coach listing...');
    const allCoaches = await coachRepo.getAllCoaches();
    console.log(`✓ Found ${allCoaches.length} coaches in database:`);
    allCoaches.forEach(coach => {
      console.log(`  - ${coach.username} (ID: ${coach.id})`);
    });
    
    console.log('\n✅ Authentication system tests completed successfully!');
    
  } catch (error) {
    console.error('❌ Authentication test failed:', error);
  } finally {
    await coachRepo.close();
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  testAuthentication().catch(console.error);
}

module.exports = { testAuthentication };