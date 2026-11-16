// Help and UI toggle functionality
document.addEventListener('DOMContentLoaded', (): void => {
    // Filter toggle functionality
    const filterToggle = document.getElementById('filter-toggle');
    const filterContent = document.getElementById('filterContent');
    if (filterToggle && filterContent) {
        filterToggle.addEventListener('click', (): void => {
            const isExpanded = filterToggle.getAttribute('aria-expanded') === 'true';
            filterToggle.setAttribute('aria-expanded', (!isExpanded).toString());
            filterContent.classList.toggle('expanded');
        });
    }

    // Help toggle functionality
    const helpToggle = document.getElementById('help-toggle');
    const helpContent = document.getElementById('help-content');

    if (helpToggle) {
        helpToggle.addEventListener('click', (event: Event): void => {
            event.preventDefault();

            if (!helpContent) return;

            const isExpanded = helpToggle.getAttribute('aria-expanded') === 'true';

            helpToggle.setAttribute('aria-expanded', (!isExpanded).toString());
            helpContent.classList.toggle('hidden');
        });
    }
});
