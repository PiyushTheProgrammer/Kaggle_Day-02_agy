// State Management
let releaseNotes = [];
let selectedUpdates = new Map(); // Map of id -> updateObj (to preserve order and metadata)
let activeFilter = 'all';
let searchQuery = '';

// DOM Elements
const refreshBtn = document.getElementById('refreshBtn');
const refreshIcon = refreshBtn.querySelector('i');
const statusIndicator = document.getElementById('statusIndicator');
const statusPulse = statusIndicator.querySelector('.status-pulse');
const statusLabel = statusIndicator.querySelector('.status-label');
const searchInput = document.getElementById('searchInput');
const filterTabs = document.getElementById('filterTabs');
const notesTimeline = document.getElementById('notesTimeline');

const loadingState = document.getElementById('loadingState');
const errorState = document.getElementById('errorState');
const errorMessage = document.getElementById('errorMessage');
const retryBtn = document.getElementById('retryBtn');
const emptyState = document.getElementById('emptyState');

// Stats Elements
const statTotalDays = document.getElementById('statTotalDays').querySelector('.stat-value');
const statFeatures = document.getElementById('statFeatures').querySelector('.stat-value');
const statIssues = document.getElementById('statIssues').querySelector('.stat-value');
const statOthers = document.getElementById('statOthers').querySelector('.stat-value');

// Floating Selection Bar
const selectionBar = document.getElementById('selectionBar');
const selectionCount = document.getElementById('selectionCount');
const clearSelectionBtn = document.getElementById('clearSelectionBtn');
const tweetSelectionBtn = document.getElementById('tweetSelectionBtn');

// Modal Elements
const tweetModal = document.getElementById('tweetModal');
const tweetTextArea = document.getElementById('tweetTextArea');
const charCounter = document.getElementById('charCounter');
const charCount = document.getElementById('charCount');
const charWarning = document.getElementById('charWarning');
const postTweetBtn = document.getElementById('postTweetBtn');
const cancelTweetBtn = document.getElementById('cancelTweetBtn');
const closeModalBtn = document.getElementById('closeModalBtn');

// Toast Container
const toastContainer = document.getElementById('toastContainer');

/* ==========================================================================
   INITIALIZATION & EVENT LISTENERS
   ========================================================================= */
document.addEventListener('DOMContentLoaded', () => {
    // Initial fetch
    fetchNotes();

    // Event Bindings
    refreshBtn.addEventListener('click', fetchNotes);
    retryBtn.addEventListener('click', fetchNotes);
    
    // Search with debounce helper
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            searchQuery = e.target.value.toLowerCase().strip();
            renderTimeline();
        }, 250);
    });

    // Filtering Tabs
    filterTabs.addEventListener('click', (e) => {
        const tab = e.target.closest('.filter-tab');
        if (!tab) return;
        
        // Update active class
        filterTabs.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        
        activeFilter = tab.dataset.category;
        renderTimeline();
    });

    // Floating Bar actions
    clearSelectionBtn.addEventListener('click', clearSelection);
    tweetSelectionBtn.addEventListener('click', openSelectionTweetModal);

    // Modal Actions
    cancelTweetBtn.addEventListener('click', closeTweetModal);
    closeModalBtn.addEventListener('click', closeTweetModal);
    tweetTextArea.addEventListener('input', updateCharCount);
    postTweetBtn.addEventListener('click', executeTweet);
});

// Helper prototype for stripping whitespaces
String.prototype.strip = function() {
    return this.replace(/^\s+|\s+$/g, '');
};

/* ==========================================================================
   FEED FETCHING & STATE
   ========================================================================= */
async function fetchNotes() {
    // Show loading UI
    setLoadingState(true);
    clearSelection();

    try {
        const response = await fetch('/api/release-notes');
        const result = await response.json();

        if (result.success) {
            releaseNotes = result.data;
            updateStats();
            renderTimeline();
            setConnectedUI(true);
            showToast('Release notes successfully updated.', 'success');
        } else {
            showError(result.error || 'Server error fetching feed.');
            setConnectedUI(false);
        }
    } catch (err) {
        showError('Network connectivity issues. Please check Flask server logs.');
        setConnectedUI(false);
    } finally {
        setLoadingState(false);
    }
}

function updateStats() {
    let daysCount = releaseNotes.length;
    let featureCount = 0;
    let issueCount = 0;
    let otherCount = 0;

    releaseNotes.forEach(day => {
        day.updates.forEach(up => {
            if (up.category === 'Feature') featureCount++;
            else if (up.category === 'Issue') issueCount++;
            else otherCount++;
        });
    });

    statTotalDays.textContent = daysCount;
    statFeatures.textContent = featureCount;
    statIssues.textContent = issueCount;
    statOthers.textContent = otherCount;
}

/* ==========================================================================
   TIMELINE RENDERING & INTERACTION
   ========================================================================= */
function renderTimeline() {
    notesTimeline.innerHTML = '';
    let visibleGroupsCount = 0;

    releaseNotes.forEach(day => {
        // Filter sub-updates
        const filteredUpdates = day.updates.filter(up => {
            // Category check
            const matchesCategory = (activeFilter === 'all') || 
                                    (activeFilter === 'Other' && !['Feature', 'Issue', 'Deprecation'].includes(up.category)) || 
                                    (up.category === activeFilter);
            
            // Search query check
            const matchesSearch = !searchQuery || 
                                  up.category.toLowerCase().includes(searchQuery) ||
                                  up.content_text.toLowerCase().includes(searchQuery) ||
                                  day.date.toLowerCase().includes(searchQuery);
            
            return matchesCategory && matchesSearch;
        });

        if (filteredUpdates.length === 0) return; // Hide dates with no matching updates
        visibleGroupsCount++;

        // Timeline Group Elements
        const groupEl = document.createElement('div');
        groupEl.className = 'timeline-group';

        const dateNode = document.createElement('div');
        dateNode.className = 'timeline-date-node';
        dateNode.innerHTML = `
            <div class="timeline-dot"></div>
            <div class="timeline-date">${day.date}</div>
        `;
        groupEl.appendChild(dateNode);

        const cardsContainer = document.createElement('div');
        cardsContainer.className = 'timeline-cards-container';

        filteredUpdates.forEach(update => {
            const isSelected = selectedUpdates.has(update.id);
            const cardEl = document.createElement('div');
            
            // Define class categories
            let catClass = 'cat-other';
            let catIcon = 'fa-circle-info';
            if (update.category === 'Feature') {
                catClass = 'cat-feature';
                catIcon = 'fa-solid fa-star';
            } else if (update.category === 'Issue') {
                catClass = 'cat-issue';
                catIcon = 'fa-solid fa-circle-exclamation';
            } else if (update.category === 'Deprecation') {
                catClass = 'cat-deprecation';
                catIcon = 'fa-solid fa-ban';
            }

            cardEl.className = `update-card ${catClass} ${isSelected ? 'selected' : ''}`;
            cardEl.dataset.id = update.id;
            
            cardEl.innerHTML = `
                <div class="card-header">
                    <div class="card-badge-group">
                        <span class="category-badge">${update.category}</span>
                    </div>
                    <div class="selection-checkbox" title="Select this update to tweet">
                        <i class="fa-solid fa-check"></i>
                    </div>
                </div>
                <div class="card-content">
                    ${update.content_html}
                </div>
                <div class="card-actions">
                    <button class="card-btn btn-copy-action" title="Copy reference link">
                        <i class="fa-regular fa-copy"></i> Copy Link
                    </button>
                    <button class="card-btn btn-tweet-action" title="Compose a Tweet about this update">
                        <i class="fa-brands fa-x-twitter"></i> Tweet
                    </button>
                </div>
            `;

            // Event listener for toggle selection
            cardEl.addEventListener('click', (e) => {
                // Prevent selection when clicking action buttons or links inside card
                if (e.target.closest('.card-actions') || e.target.tagName === 'A') {
                    return;
                }
                toggleCardSelection(update, day);
            });

            // Card Action Buttons
            cardEl.querySelector('.btn-copy-action').addEventListener('click', (e) => {
                e.stopPropagation();
                copyToClipboard(day.link);
            });

            cardEl.querySelector('.btn-tweet-action').addEventListener('click', (e) => {
                e.stopPropagation();
                openSingleTweetModal(update, day);
            });

            cardsContainer.appendChild(cardEl);
        });

        groupEl.appendChild(cardsContainer);
        notesTimeline.appendChild(groupEl);
    });

    // Empty state management
    if (visibleGroupsCount === 0) {
        emptyState.classList.remove('hidden');
        notesTimeline.classList.add('hidden');
    } else {
        emptyState.classList.add('hidden');
        notesTimeline.classList.remove('hidden');
    }
}

/* ==========================================================================
   SELECTION HANDLING & FLOATING BAR
   ========================================================================= */
function toggleCardSelection(updateObj, dayObj) {
    const cardEl = document.querySelector(`.update-card[data-id="${updateObj.id}"]`);
    
    if (selectedUpdates.has(updateObj.id)) {
        selectedUpdates.delete(updateObj.id);
        if (cardEl) cardEl.classList.remove('selected');
    } else {
        selectedUpdates.set(updateObj.id, {
            update: updateObj,
            day: dayObj
        });
        if (cardEl) cardEl.classList.add('selected');
    }
    
    updateFloatingBar();
}

function updateFloatingBar() {
    const count = selectedUpdates.size;
    selectionCount.textContent = count;

    if (count > 0) {
        selectionBar.classList.add('visible');
    } else {
        selectionBar.classList.remove('visible');
    }
}

function clearSelection() {
    selectedUpdates.clear();
    document.querySelectorAll('.update-card.selected').forEach(card => {
        card.classList.remove('selected');
    });
    updateFloatingBar();
}

/* ==========================================================================
   TWEET GENERATOR & LIMIT COMPLIANCE
   ========================================================================= */
// URLs on X are shortened to https://t.co which counts as 23 characters.
const TWITTER_URL_CHAR_COUNT = 23;

function openSingleTweetModal(updateObj, dayObj) {
    // Generate tweet text with precise limit compliance
    const tweetText = composeTweetText([ { update: updateObj, day: dayObj } ]);
    openTweetModal(tweetText);
}

function openSelectionTweetModal() {
    if (selectedUpdates.size === 0) return;
    const items = Array.from(selectedUpdates.values());
    const tweetText = composeTweetText(items);
    openTweetModal(tweetText);
}

function composeTweetText(items) {
    // Decide layout format: single update vs compilation of updates
    if (items.length === 1) {
        const { update, day } = items[0];
        
        // Base formatting:
        // "BigQuery Release (June 15, 2026) [Feature]: {content_text}\n\n{link}"
        const dateStr = day.date;
        const catStr = update.category;
        const link = day.link;
        const text = update.content_text;
        
        const prefix = `BigQuery Release (${dateStr}) [${catStr}]: `;
        const suffix = `\n\nRead more: `;
        
        // 280 (max) - prefix - suffix - t.co url limit - margin
        const maxTextLen = 280 - prefix.length - suffix.length - TWITTER_URL_CHAR_COUNT - 4;
        
        let content = text;
        if (text.length > maxTextLen) {
            content = text.substring(0, maxTextLen - 3) + '...';
        }
        
        return `${prefix}${content}${suffix}${link}`;
    } else {
        // Multi-tweet compilation
        // "BigQuery Updates (June 15, 2026):\n• [Feature] update1\n• [Issue] update2\n\n{link}"
        // Check if all selected items are on the same date or multiple dates
        const uniqueDates = Array.from(new Set(items.map(item => item.day.date)));
        let titleLine = "";
        
        if (uniqueDates.length === 1) {
            titleLine = `BigQuery Updates (${uniqueDates[0]}):\n`;
        } else {
            titleLine = `BigQuery Release Updates:\n`;
        }
        
        const link = items[0].day.link; // Default to first item link
        const suffix = `\n\nRead more: `;
        
        const listTextAvailable = 280 - titleLine.length - suffix.length - TWITTER_URL_CHAR_COUNT - 4;
        
        // Build rows and distribute character limit equally
        const rows = items.map(item => {
            const cat = item.update.category;
            const text = item.update.content_text;
            return { cat, text };
        });
        
        let draftRowsText = "";
        
        // Try building rows. If total size is too long, we will truncate each row dynamically
        const formatRow = (cat, txt) => `• [${cat}] ${txt}\n`;
        
        let isFits = true;
        rows.forEach(r => {
            draftRowsText += formatRow(r.cat, r.text);
        });
        
        if (draftRowsText.length > listTextAvailable) {
            // Truncate individual items so they fit
            const avgAvailablePerRow = Math.floor(listTextAvailable / rows.length) - 10; // safety buffer
            draftRowsText = "";
            rows.forEach(r => {
                let text = r.text;
                if (text.length > avgAvailablePerRow) {
                    text = text.substring(0, avgAvailablePerRow - 3) + '...';
                }
                draftRowsText += formatRow(r.cat, text);
            });
        }
        
        return `${titleLine}${draftRowsText.trim()}${suffix}${link}`;
    }
}

/* ==========================================================================
   TWEET MODAL CONTROLS
   ========================================================================= */
function openTweetModal(text) {
    tweetTextArea.value = text;
    updateCharCount();
    tweetModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden'; // Lock background scrolling
}

function closeTweetModal() {
    tweetModal.classList.add('hidden');
    document.body.style.overflow = ''; // Unlock background scrolling
}

function updateCharCount() {
    const rawText = tweetTextArea.value;
    
    // We must count URL length properly using Twitter's t.co length restriction of 23.
    // Let's identify URLs in the text and substitute them with a 23-char placeholder for counting.
    const urlPattern = /https?:\/\/[^\s]+/gi;
    let countedLength = rawText.length;
    
    const urls = rawText.match(urlPattern);
    if (urls) {
        urls.forEach(url => {
            countedLength = countedLength - url.length + TWITTER_URL_CHAR_COUNT;
        });
    }

    charCount.textContent = countedLength;
    
    // Visual indicators
    if (countedLength > 280) {
        charCounter.className = 'character-counter danger';
        charWarning.classList.remove('hidden');
        postTweetBtn.disabled = true;
    } else if (countedLength > 260) {
        charCounter.className = 'character-counter warning';
        charWarning.classList.add('hidden');
        postTweetBtn.disabled = false;
    } else {
        charCounter.className = 'character-counter';
        charWarning.classList.add('hidden');
        postTweetBtn.disabled = false;
    }
}

function executeTweet() {
    const tweetText = tweetTextArea.value;
    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    
    // Open X Intent
    window.open(tweetUrl, '_blank', 'noopener,noreferrer');
    
    // Close modal & confirm
    closeTweetModal();
    showToast('Redirected to X/Twitter to publish tweet.', 'success');
}

/* ==========================================================================
   UI UTILITIES & STATES
   ========================================================================= */
function setLoadingState(isLoading) {
    if (isLoading) {
        refreshIcon.classList.add('spinning');
        refreshBtn.disabled = true;
        loadingState.classList.remove('hidden');
        notesTimeline.classList.add('hidden');
        errorState.classList.add('hidden');
        emptyState.classList.add('hidden');
    } else {
        refreshIcon.classList.remove('spinning');
        refreshBtn.disabled = false;
        loadingState.classList.add('hidden');
    }
}

function showError(msg) {
    notesTimeline.classList.add('hidden');
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
    
    errorMessage.textContent = msg;
    errorState.classList.remove('hidden');
    showToast(msg, 'error');
}

function setConnectedUI(isConnected) {
    if (isConnected) {
        statusPulse.style.backgroundColor = '#10b981';
        statusPulse.style.boxShadow = '0 0 8px #10b981';
        statusLabel.textContent = 'Synchronized';
    } else {
        statusPulse.style.backgroundColor = '#ef4444';
        statusPulse.style.boxShadow = '0 0 8px #ef4444';
        statusLabel.textContent = 'Disconnected';
    }
}

function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        showToast('Reference URL copied to clipboard.', 'success');
    }).catch(err => {
        showToast('Failed to copy link.', 'error');
    });
}

function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'fa-circle-check';
    if (type === 'error') icon = 'fa-circle-xmark';
    
    toast.innerHTML = `
        <i class="fa-solid ${icon}"></i>
        <span>${message}</span>
    `;
    
    toastContainer.appendChild(toast);
    
    // Remove toast after 3.5s
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-10px)';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3500);
}
