/**
 * Component Module Loader
 * Manages loading and initialization of shared components
 */

// Component loading order (dependencies first)
const COMPONENT_LOAD_ORDER = [
    'utils/DateUtils.js',
    'utils/StatusUtils.js',
    'components/Tooltip.js',
    'components/StatusCell.js',
    'components/StatusGrid.js'
];

/**
 * Load all components in the correct order
 * @returns {Promise} Promise that resolves when all components are loaded
 */
function loadComponents() {
    return new Promise((resolve, reject) => {
        let loadedCount = 0;
        const totalComponents = COMPONENT_LOAD_ORDER.length;
        
        function loadNextComponent() {
            if (loadedCount >= totalComponents) {
                resolve();
                return;
            }
            
            const componentPath = `/js/${COMPONENT_LOAD_ORDER[loadedCount]}`;
            const script = document.createElement('script');
            
            script.onload = () => {
                loadedCount++;
                loadNextComponent();
            };
            
            script.onerror = () => {
                reject(new Error(`Failed to load component: ${componentPath}`));
            };
            
            script.src = componentPath;
            document.head.appendChild(script);
        }
        
        loadNextComponent();
    });
}

/**
 * Initialize components after DOM is ready
 */
function initializeComponents() {
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            loadComponents().catch(console.error);
        });
    } else {
        loadComponents().catch(console.error);
    }
}

// Auto-initialize if this script is loaded directly
if (typeof window !== 'undefined') {
    initializeComponents();
}

// Export for manual initialization
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        loadComponents,
        initializeComponents
    };
} else {
    window.ComponentLoader = {
        loadComponents,
        initializeComponents
    };
}