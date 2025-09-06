/**
 * Date Utility Functions
 * Handles date formatting and timestamp management
 * Requirements: 1.4
 */
class DateUtils {
    /**
     * Format timestamp for display in tooltips
     * @param {string|Date} timestamp - The timestamp to format
     * @param {string} updatedBy - Who updated the status ('system' or coach name)
     * @returns {string} Formatted timestamp string
     */
    static formatTimestamp(timestamp, updatedBy = 'system') {
        if (!timestamp) return 'Unknown';
        
        const date = new Date(timestamp);
        
        // Check if date is valid
        if (isNaN(date.getTime())) {
            return 'Invalid date';
        }
        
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
     * Format timestamp for API requests (ISO format)
     * @param {Date} date - The date to format
     * @returns {string} ISO formatted timestamp
     */
    static formatForAPI(date = new Date()) {
        return date.toISOString();
    }
    
    /**
     * Parse timestamp from API response
     * @param {string} timestamp - ISO timestamp string
     * @returns {Date} Parsed date object
     */
    static parseFromAPI(timestamp) {
        return new Date(timestamp);
    }
    
    /**
     * Get current timestamp
     * @returns {Date} Current date and time
     */
    static now() {
        return new Date();
    }
    
    /**
     * Check if a timestamp is from today
     * @param {string|Date} timestamp - The timestamp to check
     * @returns {boolean} True if timestamp is from today
     */
    static isToday(timestamp) {
        const date = new Date(timestamp);
        const today = new Date();
        
        return date.getDate() === today.getDate() &&
               date.getMonth() === today.getMonth() &&
               date.getFullYear() === today.getFullYear();
    }
    
    /**
     * Get the start of today (6:00 AM) for default status timestamps
     * @returns {Date} Today at 6:00 AM
     */
    static getTodayAt6AM() {
        const today = new Date();
        today.setHours(6, 0, 0, 0);
        return today;
    }
    
    /**
     * Check if current time is past 6:00 AM (for daily reset logic)
     * @returns {boolean} True if current time is past 6:00 AM today
     */
    static isPast6AM() {
        const now = new Date();
        const sixAM = this.getTodayAt6AM();
        return now >= sixAM;
    }
    
    /**
     * Get time until next 6:00 AM reset
     * @returns {number} Milliseconds until next 6:00 AM
     */
    static getTimeUntilNextReset() {
        const now = new Date();
        const nextReset = this.getTodayAt6AM();
        
        // If it's already past 6 AM today, get tomorrow's 6 AM
        if (now >= nextReset) {
            nextReset.setDate(nextReset.getDate() + 1);
        }
        
        return nextReset.getTime() - now.getTime();
    }
    
    /**
     * Format duration in a human-readable format
     * @param {number} milliseconds - Duration in milliseconds
     * @returns {string} Formatted duration string
     */
    static formatDuration(milliseconds) {
        const seconds = Math.floor(milliseconds / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        
        if (hours > 0) {
            return `${hours}h ${minutes % 60}m`;
        } else if (minutes > 0) {
            return `${minutes}m ${seconds % 60}s`;
        } else {
            return `${seconds}s`;
        }
    }
    
    /**
     * Validate timestamp format
     * @param {string} timestamp - Timestamp string to validate
     * @returns {boolean} True if timestamp is valid
     */
    static isValidTimestamp(timestamp) {
        if (!timestamp) return false;
        const date = new Date(timestamp);
        return !isNaN(date.getTime());
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = DateUtils;
} else {
    window.DateUtils = DateUtils;
}