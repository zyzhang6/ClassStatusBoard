/**
 * Status Management Utility Functions
 * Handles status-related operations and validations
 * Requirements: 1.1, 1.2
 */
class StatusUtils {
    // Valid status values
    static STATUS_ACTIVE = 'active';
    static STATUS_CANCELLED = 'cancelled';
    
    // Valid locations
    static LOCATIONS = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
    
    // Valid time slots
    static TIME_SLOTS = ['9am', '10am', '11am', '12pm'];
    
    /**
     * Validate status value
     * @param {string} status - Status to validate
     * @returns {boolean} True if status is valid
     */
    static isValidStatus(status) {
        return status === this.STATUS_ACTIVE || status === this.STATUS_CANCELLED;
    }
    
    /**
     * Validate location
     * @param {string} location - Location to validate
     * @returns {boolean} True if location is valid
     */
    static isValidLocation(location) {
        return this.LOCATIONS.includes(location);
    }
    
    /**
     * Validate time slot
     * @param {string} timeSlot - Time slot to validate
     * @returns {boolean} True if time slot is valid
     */
    static isValidTimeSlot(timeSlot) {
        return this.TIME_SLOTS.includes(timeSlot);
    }
    
    /**
     * Generate unique ID for a class status
     * @param {string} location - Location name
     * @param {string} timeSlot - Time slot
     * @returns {string} Unique ID
     */
    static generateStatusId(location, timeSlot) {
        return `${location}_${timeSlot}`.replace(/\s+/g, '_');
    }
    
    /**
     * Parse status ID back to location and time slot
     * @param {string} statusId - Status ID to parse
     * @returns {object} Object with location and timeSlot properties
     */
    static parseStatusId(statusId) {
        const parts = statusId.split('_');
        if (parts.length < 3) return null;
        
        // Reconstruct location (e.g., "Location_A" -> "Location A")
        const location = `${parts[0]} ${parts[1]}`;
        const timeSlot = parts[2];
        
        return { location, timeSlot };
    }
    
    /**
     * Toggle status between active and cancelled
     * @param {string} currentStatus - Current status
     * @returns {string} Toggled status
     */
    static toggleStatus(currentStatus) {
        return currentStatus === this.STATUS_ACTIVE ? 
               this.STATUS_CANCELLED : 
               this.STATUS_ACTIVE;
    }
    
    /**
     * Get display text for status
     * @param {string} status - Status value
     * @returns {string} Display text
     */
    static getStatusDisplayText(status) {
        switch (status) {
            case this.STATUS_ACTIVE:
                return 'Active';
            case this.STATUS_CANCELLED:
                return 'Cancelled';
            default:
                return 'Unknown';
        }
    }
    
    /**
     * Get CSS class for status
     * @param {string} status - Status value
     * @returns {string} CSS class name
     */
    static getStatusCSSClass(status) {
        return this.isValidStatus(status) ? status : 'unknown';
    }
    
    /**
     * Create default status object
     * @param {string} location - Location name
     * @param {string} timeSlot - Time slot
     * @returns {object} Default status object
     */
    static createDefaultStatus(location, timeSlot) {
        return {
            id: this.generateStatusId(location, timeSlot),
            location: location,
            timeslot: timeSlot,
            status: this.STATUS_ACTIVE,
            last_updated: DateUtils.getTodayAt6AM().toISOString(),
            updated_by: 'system'
        };
    }
    
    /**
     * Validate complete status object
     * @param {object} statusObj - Status object to validate
     * @returns {boolean} True if status object is valid
     */
    static isValidStatusObject(statusObj) {
        return statusObj &&
               typeof statusObj.location === 'string' &&
               typeof statusObj.timeslot === 'string' &&
               this.isValidLocation(statusObj.location) &&
               this.isValidTimeSlot(statusObj.timeslot) &&
               this.isValidStatus(statusObj.status) &&
               DateUtils.isValidTimestamp(statusObj.last_updated);
    }
    
    /**
     * Generate all default status objects for initialization
     * @returns {Array} Array of default status objects
     */
    static generateAllDefaultStatuses() {
        const statuses = [];
        
        this.LOCATIONS.forEach(location => {
            this.TIME_SLOTS.forEach(timeSlot => {
                statuses.push(this.createDefaultStatus(location, timeSlot));
            });
        });
        
        return statuses;
    }
    
    /**
     * Filter statuses by location
     * @param {Array} statuses - Array of status objects
     * @param {string} location - Location to filter by
     * @returns {Array} Filtered status objects
     */
    static filterByLocation(statuses, location) {
        return statuses.filter(status => status.location === location);
    }
    
    /**
     * Filter statuses by time slot
     * @param {Array} statuses - Array of status objects
     * @param {string} timeSlot - Time slot to filter by
     * @returns {Array} Filtered status objects
     */
    static filterByTimeSlot(statuses, timeSlot) {
        return statuses.filter(status => status.timeslot === timeSlot);
    }
    
    /**
     * Get status statistics
     * @param {Array} statuses - Array of status objects
     * @returns {object} Statistics object
     */
    static getStatusStatistics(statuses) {
        const stats = {
            total: statuses.length,
            active: 0,
            cancelled: 0,
            byLocation: {},
            byTimeSlot: {}
        };
        
        statuses.forEach(status => {
            // Count by status
            if (status.status === this.STATUS_ACTIVE) {
                stats.active++;
            } else if (status.status === this.STATUS_CANCELLED) {
                stats.cancelled++;
            }
            
            // Count by location
            if (!stats.byLocation[status.location]) {
                stats.byLocation[status.location] = { active: 0, cancelled: 0 };
            }
            stats.byLocation[status.location][status.status]++;
            
            // Count by time slot
            if (!stats.byTimeSlot[status.timeslot]) {
                stats.byTimeSlot[status.timeslot] = { active: 0, cancelled: 0 };
            }
            stats.byTimeSlot[status.timeslot][status.status]++;
        });
        
        return stats;
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = StatusUtils;
} else {
    window.StatusUtils = StatusUtils;
}