// Utility functions for timestamp management and daily reset logic

/**
 * Format timestamp for display in tooltips
 * @param {string} timestamp - ISO timestamp string
 * @param {string} updatedBy - Who updated the status ('system' or coach name)
 * @returns {string} Formatted display string
 */
function formatTimestamp(timestamp, updatedBy = 'system') {
  const date = new Date(timestamp);
  const now = new Date();
  
  // Check if it's today
  const isToday = date.toDateString() === now.toDateString();
  
  const timeString = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
  
  if (updatedBy === 'system') {
    if (isToday) {
      return `Default status - ${timeString}`;
    } else {
      return `Default status - ${date.toLocaleDateString()} ${timeString}`;
    }
  } else {
    if (isToday) {
      return `Updated at ${timeString}`;
    } else {
      return `Updated ${date.toLocaleDateString()} at ${timeString}`;
    }
  }
}

/**
 * Get the next 6:00 AM reset time
 * @returns {Date} Next reset time
 */
function getNextResetTime() {
  const now = new Date();
  const resetTime = new Date();
  
  // Set to 6:00 AM today
  resetTime.setHours(6, 0, 0, 0);
  
  // If it's already past 6:00 AM today, set to 6:00 AM tomorrow
  if (now >= resetTime) {
    resetTime.setDate(resetTime.getDate() + 1);
  }
  
  return resetTime;
}

/**
 * Check if it's time for daily reset (6:00 AM)
 * @returns {boolean} True if it's reset time
 */
function isResetTime() {
  const now = new Date();
  const hours = now.getHours();
  const minutes = now.getMinutes();
  
  // Check if it's exactly 6:00 AM (within a 1-minute window)
  return hours === 6 && minutes === 0;
}

/**
 * Get milliseconds until next reset time
 * @returns {number} Milliseconds until next reset
 */
function getMillisecondsUntilReset() {
  const now = new Date();
  const nextReset = getNextResetTime();
  return nextReset.getTime() - now.getTime();
}

/**
 * Create a timestamp for system reset (6:00 AM)
 * @returns {string} ISO timestamp string for 6:00 AM today
 */
function createResetTimestamp() {
  const resetTime = new Date();
  resetTime.setHours(6, 0, 0, 0);
  return resetTime.toISOString();
}

/**
 * Check if a timestamp is from today
 * @param {string} timestamp - ISO timestamp string
 * @returns {boolean} True if timestamp is from today
 */
function isToday(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  return date.toDateString() === now.toDateString();
}

/**
 * Check if a timestamp is from the current reset period (since last 6:00 AM)
 * @param {string} timestamp - ISO timestamp string
 * @returns {boolean} True if timestamp is from current reset period
 */
function isCurrentResetPeriod(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  
  // Get last 6:00 AM
  const lastReset = new Date();
  lastReset.setHours(6, 0, 0, 0);
  
  // If current time is before 6:00 AM, use yesterday's 6:00 AM
  if (now.getHours() < 6) {
    lastReset.setDate(lastReset.getDate() - 1);
  }
  
  return date >= lastReset;
}

/**
 * Get a human-readable relative time string
 * @param {string} timestamp - ISO timestamp string
 * @returns {string} Relative time string (e.g., "2 hours ago", "just now")
 */
function getRelativeTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffMinutes < 1) {
    return 'just now';
  } else if (diffMinutes < 60) {
    return `${diffMinutes} minute${diffMinutes === 1 ? '' : 's'} ago`;
  } else if (diffHours < 24) {
    return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  } else {
    return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
  }
}

module.exports = {
  formatTimestamp,
  getNextResetTime,
  isResetTime,
  getMillisecondsUntilReset,
  createResetTimestamp,
  isToday,
  isCurrentResetPeriod,
  getRelativeTime
};