const { ClassStatusRepository, CoachRepository } = require('./index');

async function inspectDatabase() {
  const classStatusRepo = new ClassStatusRepository();
  const coachRepo = new CoachRepository();
  
  try {
    console.log('=== Database Inspection ===\n');
    
    await classStatusRepo.initialize();
    await coachRepo.initialize();
    
    // Inspect class statuses
    console.log('📊 Class Status Records:');
    const allStatuses = await classStatusRepo.getAllClassStatuses();
    
    console.log(`Total records: ${allStatuses.length}\n`);
    
    // Group by location for better display
    const locations = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
    const timeslots = ['9am', '10am', '11am', '12pm'];
    
    console.log('Status Grid:');
    console.log('Location    | 9am    | 10am   | 11am   | 12pm   |');
    console.log('------------|--------|--------|--------|--------|');
    
    for (const location of locations) {
      let row = `${location.padEnd(11)} |`;
      for (const timeslot of timeslots) {
        const status = allStatuses.find(s => s.location === location && s.timeslot === timeslot);
        const statusText = status ? (status.status === 'active' ? '🟢' : '🔴') : '❓';
        row += ` ${statusText.padEnd(6)} |`;
      }
      console.log(row);
    }
    
    console.log('\n📋 Detailed Records:');
    allStatuses.forEach((status, index) => {
      console.log(`${index + 1}. ${status.location} - ${status.timeslot}: ${status.status} (Updated: ${new Date(status.last_updated).toLocaleString()}, By: ${status.updated_by})`);
    });
    
    // Inspect coaches
    console.log('\n👥 Coach Records:');
    const allCoaches = await coachRepo.getAllCoaches();
    console.log(`Total coaches: ${allCoaches.length}`);
    
    if (allCoaches.length > 0) {
      allCoaches.forEach((coach, index) => {
        console.log(`${index + 1}. ${coach.username} (ID: ${coach.id}, Created: ${new Date(coach.created_at).toLocaleString()})`);
      });
    } else {
      console.log('No coaches found in database');
    }
    
  } catch (error) {
    console.error('Error inspecting database:', error);
  } finally {
    await classStatusRepo.close();
    await coachRepo.close();
  }
}

// Run the inspection
if (require.main === module) {
  inspectDatabase()
    .then(() => {
      console.log('\nDatabase inspection completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Database inspection failed:', error);
      process.exit(1);
    });
}

module.exports = inspectDatabase;