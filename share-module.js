// ==================== SHARE MODULE - EMAIL AUTH ====================
class ShareModule {
    constructor() {
        this.currentUser     = null;
        this.userId          = null;   // Firebase Auth UID (replaces encodedPhone)
        this.encodedPhone    = null;   // legacy alias = userId (kept for compat)
        this.mainDB          = null;
        this.shareDB         = null;
        this.shareApp        = null;
        this.shareDatabaseUrl = null;
        this.siteUrl         = null;
        this.secureLinks     = {};
        this.currentSection  = 'create';

        // Selected photos for sharing (no limit)
        this.selectedPhotoIds = new Set();
        this.availablePhotos  = [];

        this.editMode          = false;
        this.currentEditLinkId = null;
        this.containerRendered = false;
    }

    // ========== INITIALIZATION ==========
    async initShareModule() {
        try {
            const auth = window.authModule || window.authDataManager;

            if (auth && (auth.isLoggedIn?.() || auth.isAuthenticated)) {
                this.currentUser  = auth.getUser ? auth.getUser() : auth.currentUser;
                this.userId       = auth.getUserId ? auth.getUserId() : (this.currentUser?.uid || null);
                this.encodedPhone = this.userId;
                this.mainDB       = auth.getMasterDB ? auth.getMasterDB()
                                : (auth.masterDB || auth.getDatabase?.() || null);
            } else {
                this.loadUserDataFromStorage();
            }

            if (!this.userId) {
                console.warn('[Share] No authenticated user — share features disabled');
                return false;
            }

            if (!this.mainDB && window.firebase) {
                try { this.mainDB = firebase.database(); } catch (_) {}
            }

            // Share data lives in the SAME database as auth/user data.
            this.shareDB = this.mainDB;
            if (!this.shareDB) {
                console.error('[Share] Main DB not available — cannot store shares');
                return false;
            }
            console.log('[Share] Using main DB for share data:',
                this.mainDB.app.options.databaseURL);

            await this.getSiteUrl();
            await this.loadUserLinks();
            if (this.currentSection === 'links') this.renderLinksList();
            return true;
        } catch (error) {
            console.error('Error initializing share module:', error);
            this.showError('Could not initialise sharing features. Please refresh the page.');
            return false;
        }
    }

    // STEP 1: Read share database URL from main database
    async getShareDatabaseUrl() {
        if (!this.mainDB) {
            console.error('Main database not available');
            return null;
        }

        try {
            const snapshot = await this.mainDB.ref('shareURL/url').once('value');

            if (snapshot.exists()) {
                this.shareDatabaseUrl = snapshot.val();
                console.log('Share database URL found:', this.shareDatabaseUrl);
                localStorage.setItem('shareDatabaseUrl', this.shareDatabaseUrl);
                return this.shareDatabaseUrl;
            }

            const backup = await this.mainDB.ref('shareURL/value').once('value');
            if (backup.exists()) {
                this.shareDatabaseUrl = backup.val();
                console.log('Share database URL found (backup):', this.shareDatabaseUrl);
                localStorage.setItem('shareDatabaseUrl', this.shareDatabaseUrl);
                return this.shareDatabaseUrl;
            }

            console.error('No share database URL found in main database');
            return null;
        } catch (error) {
            console.error('Error reading share database URL:', error);
            const cached = localStorage.getItem('shareDatabaseUrl');
            if (cached) {
                this.shareDatabaseUrl = cached;
                return cached;
            }
            return null;
        }
    }

    // STEP 2: Read site URL from master database
    // Site URL is used only to build the shareable link.
    // Site URL is read from the main DB node siteURL/url (or siteURL/value).
    // No localStorage cache, no inline fallback — DB is the single source of truth.

        // ========== SITE URL (used to build public share links) ==========
    /**
     * Resolve the base URL used to open share.html.
     *
     * Priority order:
     *   1. `siteURL/url`   in the main DB (string)
     *   2. `siteURL/value` in the main DB (string, legacy)
     *   3. Inferred from window.location (assumes share.html is a sibling)
     *   4. Hardcoded default
     *
     * The DB is always authoritative when set; the fallbacks only kick in
     * when the DB node is missing so the app doesn't produce broken links.
     */
    async getSiteUrl() {
        // 1 + 2 — read from DB
        if (this.mainDB) {
            try {
                let snap = await this.mainDB.ref('siteURL/url').once('value');
                if (!snap.exists()) {
                    snap = await this.mainDB.ref('siteURL/value').once('value');
                }

                if (snap.exists()) {
                    const url = this.normalizeSiteUrl(snap.val());
                    if (url) {
                        this.siteUrl = url;
                        console.log('[Share] Site URL (from DB):', this.siteUrl);
                        return this.siteUrl;
                    }
                }
                console.warn('[Share] siteURL/url is missing or empty in main DB — using fallback');
            } catch (err) {
                console.warn('[Share] Could not read siteURL from DB:', err.message);
            }
        } else {
            console.warn('[Share] Main DB not available — using fallback site URL');
        }

        // 3 — infer from window.location
        const inferred = this.inferSiteUrlFromLocation();
        if (inferred) {
            this.siteUrl = inferred;
            console.warn('[Share] Using inferred site URL:', this.siteUrl);
            console.warn('[Share] To lock this in, set the string `siteURL/url` in your Realtime Database.');
            return this.siteUrl;
        }

        // 4 — hardcoded default
        this.siteUrl = 'https://xdrives.github.io/web/share.html';
        console.warn('[Share] Using default site URL:', this.siteUrl);
        return this.siteUrl;
    }

    /**
     * Normalize whatever string is in DB into a usable base URL.
     * - trims whitespace
     * - adds https:// when a scheme is missing
     */
    normalizeSiteUrl(raw) {
        if (raw == null) return null;
        let url = String(raw).trim();
        if (!url) return null;
        if (!/^https?:\/\//i.test(url)) {
            url = 'https://' + url;
        }
        return url;
    }

    /**
     * Guess the base URL of share.html from the current page.
     * Assumes share.html lives in the same directory as the current page.
     */
    inferSiteUrlFromLocation() {
        try {
            const { origin, pathname } = window.location;
            if (!origin || origin === 'null') return null;
            // Replace the last path segment (filename or '') with share.html
            const dir = pathname.replace(/[^/]*$/, '');
            return `${origin}${dir}share.html`;
        } catch (_) {
            return null;
        }
    }

    /** Synchronous accessor — always returns a value when possible. */
    getSiteUrlSync() {
        if (this.siteUrl) return this.siteUrl;
        const inferred = this.inferSiteUrlFromLocation();
        if (inferred) {
            this.siteUrl = inferred;
            return inferred;
        }
        this.siteUrl = 'https://xdrives.github.io/web/share.html';
        return this.siteUrl;
    }

    /**
     * Build the public share URL for a given link id.
     * Handles the case where the base URL already contains a query string.
     */
    buildShareUrl(linkId) {
        if (!linkId) return null;
        const base = this.getSiteUrlSync();
        if (!base) return null;
        const sep = base.includes('?') ? '&' : '?';
        return `${base}${sep}id=${encodeURIComponent(linkId)}`;
    }

    // STEP 3: Connect to share database
    async connectToShareDatabase() {
        if (!this.shareDatabaseUrl) {
            console.error('No share database URL available');
            this.showError('Share database URL not configured. Please contact support.');
            return false;
        }

        try {
            const existingApp = firebase.apps.find(app =>
                app.options && app.options.databaseURL === this.shareDatabaseUrl
            );

            if (existingApp) {
                this.shareApp = existingApp;
                this.shareDB  = existingApp.database();
                console.log('Using existing share database connection');
            } else {
                const appName = `shareDB_${Date.now()}`;
                this.shareApp = firebase.initializeApp(
                    { databaseURL: this.shareDatabaseUrl },
                    appName
                );
                this.shareDB = this.shareApp.database();
                console.log('Connected to share database:', this.shareDatabaseUrl);
            }

            const connectedRef = this.shareDB.ref('.info/connected');
            const isConnected  = await connectedRef.once('value');
            if (isConnected.val() === true) {
                console.log('Share database connection confirmed');
                return true;
            }

            console.warn('Share database connection may be unavailable');
            this.showError('Cannot reach share database. Some features may be limited.');
            return false;
        } catch (error) {
            console.error('Error connecting to share database:', error);
            this.showError('Failed to connect to share database. Please check your internet connection.');
            return false;
        }
    }

    loadUserDataFromStorage() {
        try {
            const userDataStr = localStorage.getItem('currentUser');
            if (!userDataStr) return;

            const user = JSON.parse(userDataStr);
            if (!user) return;

            this.currentUser  = user;
            this.userId       = user.uid || user.userId || null;
            this.encodedPhone = this.userId;

            if (!this.mainDB && window.authModule) {
                this.mainDB = window.authModule.getMasterDB?.()
                           || window.authModule.masterDB
                           || null;
            }
        } catch (error) {
            console.error('Error loading user data:', error);
        }
    }

    // ========== BACKWARD-COMPAT STUBS ==========
    encodePhone(x) { return x ? String(x) : ''; }
    decodePhone(x) { return x ? String(x) : ''; }

    // ========== ID GENERATION ==========
    generateId() {
        return 'share_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    // ========== DATABASE OPERATIONS ==========
async loadUserLinks() {
    if (!this.userId || !this.shareDB) {
        console.warn('Cannot load links: No share database connection');
        return;
    }
    try {
        const userLinksSnapshot = await this.shareDB.ref(`userLinks/${this.userId}`).once('value');
        const userLinkIds = userLinksSnapshot.val() || {};

        // Fire ALL link reads in parallel → ~1 round-trip instead of N
        const entries = await Promise.all(
            Object.keys(userLinkIds).map(id =>
                this.shareDB.ref(`shareLinks/${id}`).once('value')
                    .then(snap => [id, snap.val()])
            )
        );

        this.secureLinks = {};
        for (const [id, data] of entries) {
            if (data) this.secureLinks[id] = data;
        }

        if (this.currentSection === 'links') this.renderLinksList();
    } catch (error) {
        console.error('Error loading user links:', error);
        this.secureLinks = {};
        this.showError('Failed to load shared links. Please check your connection.');
    }
}

    async saveUserLinks() {
        if (!this.userId || !this.shareDB) {
            throw new Error('Not connected to database');
        }

        for (const [linkId, linkData] of Object.entries(this.secureLinks)) {
            await this.shareDB.ref(`shareLinks/${linkId}`).set(linkData);
            await this.shareDB.ref(`userLinks/${this.userId}/${linkId}`).set(true);
        }
        console.log(`Saved ${Object.keys(this.secureLinks).length} links to main database`);
        return true;
    }

    async deleteLink(linkId) {
        if (!this.shareDB || !this.userId) return false;

        try {
            await this.shareDB.ref(`sharePhotos/${linkId}`).remove();
            await this.shareDB.ref(`shareLinks/${linkId}`).remove();
            await this.shareDB.ref(`userLinks/${this.userId}/${linkId}`).remove();
            delete this.secureLinks[linkId];
            console.log(`Link ${linkId} deleted from share database`);
            return true;
        } catch (error) {
            console.error('Error deleting from share database:', error);
            return false;
        }
    }

    async updateLinkStatus(linkId, newStatus) {
        if (!this.shareDB || !this.userId) return false;

        try {
            const linkData = this.secureLinks[linkId];
            if (!linkData) return false;

            linkData.status = newStatus;
            this.secureLinks[linkId] = linkData;

            await this.shareDB.ref(`shareLinks/${linkId}`).update({ status: newStatus });
            return true;
        } catch (error) {
            console.error('Error updating link status:', error);
            return false;
        }
    }

    async toggleLinkStatus(linkId) {
        const link = this.secureLinks[linkId];
        if (!link) return false;

        const newStatus = link.status === 'active' ? 'pending' : 'active';
        const success   = await this.updateLinkStatus(linkId, newStatus);

        if (success) {
            this.showSuccess(`Link ${newStatus === 'active' ? 'activated' : 'paused'} successfully!`);
        }
        return success;
    }


    // ========== UNIFIED CREATE LINK ==========
    async createShareLink(title, textContent, photoIds, password, hasPassword, expiration,
                        viewOnce = false, viewOnceSeconds = 10, status = 'active',
                        watermarkText = null, maxUniqueViewers = null, options = {}) {
        // Enforce the per-user link limit 
        // If we're already at 10 links, try to free exactly ONE slot by
        // removing a single destroyed/expired link. If nothing can be
        // freed, block creation with a clear message.
        await this.ensureSlotAvailable(10);
        const linkId = this.generateId();
        const now    = new Date().toISOString();

        const photos = await this.buildPhotosForStorage(photoIds, options.onProgress);

        const linkMeta = {
            id: linkId,
            title,
            type: 'mixed',
            textContent: textContent || '',
            photoCount: photos.length,
            password,
            hasPassword,
            createdAt: now,
            expiration: expiration || null,
            views: 0,
            uniqueVisitors: 0,
            ownerEmail: this.currentUser?.email || null,
            ownerName:  this.currentUser?.displayName || this.currentUser?.name || null,
            ownerId:    this.userId,
            viewOnce,
            viewOnceSeconds: viewOnce ? viewOnceSeconds : null,
            isDestroyed: false,
            status,
            watermarkText,
            maxUniqueViewers: maxUniqueViewers || null,   // <-- NEW
        };


        // ⬇️ Write meta first, then photos one-at-a-time so a single huge
        //    photo can never push us over Firebase's per-write size limit.
        try {
            await this.shareDB.ref(`shareLinks/${linkId}`).set(linkMeta);
            for (let i = 0; i < photos.length; i++) {
                await this.shareDB.ref(`sharePhotos/${linkId}/${i}`).set(photos[i]);
            }
            await this.shareDB.ref(`userLinks/${this.userId}/${linkId}`).set(true);
        } catch (error) {
            console.error('Failed to save link:', error);
            // Best-effort cleanup on partial write
            try { await this.shareDB.ref(`shareLinks/${linkId}`).remove(); } catch (_) {}
            try { await this.shareDB.ref(`sharePhotos/${linkId}`).remove(); } catch (_) {}
            try { await this.shareDB.ref(`userLinks/${this.userId}/${linkId}`).remove(); } catch (_) {}
            throw new Error(`Could not save link: ${error.message}`);
        }

        const storedLink = { ...linkMeta, photos };
        this.secureLinks[linkId] = storedLink;
        const secureUrl = this.buildShareUrl(linkId);
        return { linkId, secureUrl, linkData: storedLink };
    }

    // ========== STATISTICS ==========
    getStats() {
        const links = Object.values(this.secureLinks);
        const totalLinks  = links.length;
        const totalViews  = links.reduce((sum, l) => sum + (l.views || 0), 0);
        const limitedLinks = links.filter(l => !!l.maxUniqueViewers).length;

        const now = new Date();
        const activeLinks = links.filter(l => {
            if (l.isDestroyed) return false;
            if (!l.expiration) return true;
            return new Date(l.expiration) > now;
        }).length;

        const expiredLinks = links.filter(l => {
            if (l.isDestroyed) return false;
            if (!l.expiration) return false;
            return new Date(l.expiration) <= now;
        }).length;

        const destroyedLinks    = links.filter(l => l.isDestroyed).length;
        const viewOnceLinks     = links.filter(l => l.viewOnce).length;
        const passwordProtected = links.filter(l => l.hasPassword).length;
        const openLinks         = links.filter(l => !l.hasPassword).length;

        return {
            totalLinks, totalViews, activeLinks, expiredLinks,
            destroyedLinks, viewOnceLinks, passwordProtected, openLinks
        };
    }

    isLinkAccessible(linkData) {
        if (!linkData) return false;
        if (linkData.status === 'pending') return false;
        if (linkData.isDestroyed) return false;
        if (linkData.expiration && new Date(linkData.expiration) < new Date()) return false;
        return true;
    }

    // ========== PHOTO SELECTION ==========
    togglePhotoSelection(photoId) {
        if (this.selectedPhotoIds.has(photoId)) this.selectedPhotoIds.delete(photoId);
        else this.selectedPhotoIds.add(photoId);
        this.updatePhotoUI();
    }

updatePhotoUI() {
    const countEl = document.getElementById('selectedPhotoCount');
    if (countEl) countEl.textContent =
        `${this.selectedPhotoIds.size} photo(s) selected (max 5)`;

    this.renderPhotoSelectionGrid();

    const emptyActionDiv = document.getElementById('emptyPhotosAction');
    if (emptyActionDiv) emptyActionDiv.style.display = 'block';

    // Watermark only makes sense when at least one photo is selected
    this.updateWatermarkAvailability();

    const createBtn = document.getElementById('createLinkSubmitBtn');
    if (createBtn) createBtn.disabled = false;
}

/**
 * Enable/disable the Watermark option based on the current photo selection.
 * - No photos → force toggle OFF, disable it, hide the text input,
 *   grey out the row and update the description so the user knows why.
 * - Photos present → re-enable the toggle.
 */
updateWatermarkAvailability() {
    const watermarkToggle = document.getElementById('watermarkToggle');
    if (!watermarkToggle) return;

    const watermarkContainer = document.getElementById('watermarkTextContainer');
    const optionEl = watermarkToggle.closest('.section-option');
    const descEl   = optionEl?.querySelector('.section-option-desc');
    const hasPhotos = this.selectedPhotoIds.size > 0;

    if (hasPhotos) {
        watermarkToggle.disabled = false;
        if (optionEl) optionEl.style.opacity = '1';
        if (descEl)   descEl.textContent = 'Overlay custom text on all shared images';
    } else {
        // No photos → force off + disable + hide input
        watermarkToggle.checked  = false;
        watermarkToggle.disabled = true;
        if (watermarkContainer) watermarkContainer.style.display = 'none';
        if (optionEl) optionEl.style.opacity = '0.5';
        if (descEl)   descEl.textContent = 'Add at least one photo to enable watermarking';
    }
}

    // ========== UI METHODS ==========
    async render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (!this.containerRendered) {
            container.innerHTML = this.getShareHTML();
            this.setupEventListeners();        // ← everything above is wired here
            this.showSection(this.currentSection);
            await this.initShareModule();
            this.containerRendered = true;
        } else {
            this.renderLinksList();
            this.updatePhotoUI();
        }
    }

    getShareHTML() {
        return `
            <div class="share-container">
                <div class="navbar">
                     <div class="nav-item active" data-section="create">
                        <i class="fas fa-plus-circle nav-icon" id="shareNavIcon"></i>
                        <span class="nav-text" id="shareNavTitle">Create</span>
                    </div>
                    <div class="nav-item" data-section="links">
                        <i class="fas fa-link nav-icon"></i>
                        <span class="nav-text">My Links</span>
                    </div>
                    <div class="nav-item danger" data-section="about">
                        <i class="fas fa-info-circle nav-icon"></i>
                        <span class="nav-text">About</span>
                    </div>
                </div>

                <div class="share-content">
                    <!-- CREATE SECTION -->
                    <div class="share-section" id="create-section">
                        <div class="share-card">
                            <form id="createLinkForm">
                                <!-- Content card: Title always visible, Text+Photos collapsible -->
                                <div class="section-card">
                                    <div class="section-card-header">
                                        <div class="section-card-title">
                                            <i class="fas fa-file-alt"></i>
                                            <span>Content</span>
                                        </div>
                                        <span class="section-card-badge">
                                            <i class="fas fa-pen"></i> Title &amp; Text
                                        </span>
                                    </div>
                                    <div class="section-card-content">
                                        <!-- Title — ALWAYS VISIBLE -->
                                        <div class="form-group">
                                            <label class="form-label">Link Title *</label>
                                            <input type="text" id="linkTitle" class="form-input"
                                                placeholder="e.g., Vacation Memories, Secret Notes"
                                                required maxlength="24">
                                        </div>
                                        
                                        <!-- Collapsible: Photos + Note -->
                                        <div class="share-section-toggle" style="display: flex; align-items: center;" data-action="content">
                                            <div class="section-option-info">
                                                <div class="section-option-icon">
                                                    <i class="fas fa-photo-video"></i>
                                                </div>
                                                <div>
                                                    <div class="section-option-label">Photos &amp; Note</div>
                                                    <div class="section-option-desc">
                                                        Optional images or note &nbsp;·&nbsp;
                                                        <span id="selectedPhotoCount">0 photo(s) selected</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <i class="fas fa-chevron-right action-indicator section-toggle-indicator"></i>
                                        </div>

                                        <div id="contentContainer" style="display: none;">
                                            <div class="section-divider"></div>
                                            <!-- Photos sub-header -->
                                            <div class="form-group" style="margin-top: 4px;">
                                                <label class="form-label">Photos to Share</label>
                                            </div>
                                            <div id="photoSelectionGrid" class="photo-selection-grid"></div>
                                            <div id="emptyPhotosAction">
                                                <button type="button" id="uploadPhotosBtn" class="btn btn-primary">
                                                    <i class="fas fa-paperclip"></i> Add Photos
                                                </button>
                                                <input type="file" id="uploadPhotosInput" accept="image/*" multiple hidden>
                                                <div class="form-help">Attach images from your device (max 5) – they will appear above.</div>
                                            </div>
                                            <!-- Note (shown below photos in viewer) -->
                                            <div class="form-group">
                                                <label class="form-label">Note</label>
                                                <textarea id="linkContent" class="form-textarea" rows="4"
                                                        placeholder="Write a note to show below the photos..."></textarea>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <!-- Security & Privacy Section -->
                                <div class="section-card">
                                    <div class="section-card-header">
                                        <div class="section-card-title">
                                            <i class="fas fa-shield-alt"></i>
                                            <span>Security &amp; Privacy</span>
                                        </div>
                                        <span class="section-card-badge">
                                            <i class="fas fa-lock"></i> Password Protected
                                        </span>
                                    </div>

                                    <!-- Password Protection -->
                                    <div class="section-option">
                                        <div class="section-option-info">
                                            <div class="section-option-icon"><i class="fas fa-lock"></i></div>
                                            <div>
                                                <div class="section-option-label">Password Protection</div>
                                                <div class="section-option-desc">Require a password to view this content</div>
                                            </div>
                                        </div>
                                        <label class="toggle-switch">
                                            <input type="checkbox" id="passwordProtectionToggle">
                                            <span class="toggle-slider"></span>
                                        </label>
                                    </div>
                                    <div class="section-option-container" id="passwordFieldGroup" style="display: none;">
                                        <div class="password-input-group">
                                            <input type="password" class="form-input" id="linkPassword"
                                                placeholder="Min. 4 characters" minlength="4">
                                            <button type="button" class="toggle-password-btn" data-target="linkPassword">
                                                <i class="fas fa-eye"></i>
                                            </button>
                                        </div>
                                    </div>
                                    <div class="section-divider"></div>
                                    <!-- Ephemeral Access (combined) -->
                                    <div class="section-option">
                                        <div class="section-option-info">
                                            <div class="section-option-icon"><i class="fas fa-hourglass-half"></i></div>
                                            <div>
                                                <div class="section-option-label">Ephemeral Access</div>
                                                <div class="section-option-desc" id="ephemeralSummaryText">Limit who can open the link and how briefly</div>
                                            </div>
                                        </div>
                                        <label class="toggle-switch">
                                            <input type="checkbox" id="ephemeralToggle">
                                            <span class="toggle-slider"></span>
                                        </label>
                                    </div>
                                    <div class="section-option-container" id="ephemeralContainer" style="display: none;">
                                        <!-- SINGLE ROW: checkbox · slider · stepper — each with label + desc -->
                                        <div class="section-single-row">
                                            <!-- ===== 1. View Once ===== -->
                                            <div class="section-row-group">
                                                <div class="ephemeral-control-label">
                                                    <i class="fas fa-eye-slash"></i>&nbsp;View Once
                                                </div>
                                                <div class="view-once-checkbox">
                                                    <input type="checkbox" id="viewOnceToggle" class="view-once-checkbox-input">
                                                    <div class="ephemeral-duration-inline">
                                                        <input type="range" id="viewOnceSecondsSlider"
                                                            min="1" max="10" step="1" value="3"
                                                            class="view-once-range">
                                                        <span class="duration-value">
                                                            <strong id="secondsValueDisplay">3</strong><span>s</span>
                                                        </span>
                                                    </div>
                                                </div>
                                                <div class="ephemeral-control-desc">
                                                    Self-destruct after each viewer's countdown
                                                </div>
                                            </div>
                                            <div class="horizontal-divider"></div>
                                            <!-- ===== 2. Max Unique Viewers (stepper) ===== -->
                                            <div class="section-row-group">
                                                <div class="ephemeral-control-label">
                                                    <i class="fas fa-users"></i>&nbsp;Max Unique Viewers
                                                </div>
                                                <div class="stepper">
                                                    <button type="button" class="step-btn" id="maxViewersDecrement" aria-label="Decrease">
                                                        <i class="fas fa-minus"></i>
                                                    </button>
                                                    <input type="number" id="maxViewersInput" class="step-input"
                                                        min="1" max="1000" value="1" inputmode="numeric">
                                                    <button type="button" class="step-btn" id="maxViewersIncrement" aria-label="Increase">
                                                        <i class="fas fa-plus"></i>
                                                    </button>
                                                </div>
                                                <div class="ephemeral-control-desc">
                                                    Only this many people can open the link (1–1000).
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="section-divider"></div>
                                    <!-- Watermark -->
                                    <div class="section-option">
                                        <div class="section-option-info">
                                            <div class="section-option-icon"><i class="fas fa-copyright"></i></div>
                                            <div>
                                                <div class="section-option-label">Watermark Photos</div>
                                                <div class="section-option-desc">Overlay custom text on all shared images</div>
                                            </div>
                                        </div>
                                        <label class="toggle-switch">
                                            <input type="checkbox" id="watermarkToggle">
                                            <span class="toggle-slider"></span>
                                        </label>
                                    </div>
                                    <div class="section-option-container" id="watermarkTextContainer" style="display: none;">
                                        <input type="text" id="watermarkText" class="form-input"
                                            placeholder="e.g., Confidential, © 2026, Private"
                                            value="Confidential" maxlength="30">
                                        <div class="form-help" style="margin-top: 4px;">Max 30 characters</div>
                                    </div>
                                    <div class="section-divider"></div>

                                    <!-- NEW: Custom Expiration -->
                                    <div class="section-option">
                                        <div class="section-option-info">
                                            <div class="section-option-icon"><i class="fas fa-calendar-alt"></i></div>
                                            <div>
                                                <div class="section-option-label">Custom Expiration</div>
                                                <div class="section-option-desc">Set a custom expiration (default: 7 days)</div>
                                            </div>
                                        </div>
                                        <label class="toggle-switch">
                                            <input type="checkbox" id="expirationToggle">
                                            <span class="toggle-slider"></span>
                                        </label>
                                    </div>
                                    <div class="section-option-container" id="expirationContainer" style="display: none;">
                                        <div class="expiration-duration">
                                            <div class="expiration-unit">
                                                <span class="expiration-unit-label">Days</span>
                                                <div class="stepper">
                                                    <button type="button" class="step-btn" data-unit="days" data-delta="-1">−</button>
                                                    <input type="number" id="durationDays" class="step-input" value="0" min="0" max="7" readonly>
                                                    <button type="button" class="step-btn" data-unit="days" data-delta="1">+</button>
                                                </div>
                                            </div>
                                            <div class="expiration-unit">
                                                <span class="expiration-unit-label">Hours</span>
                                                <div class="stepper">
                                                    <button type="button" class="step-btn" data-unit="hours" data-delta="-1">−</button>
                                                    <input type="number" id="durationHours" class="step-input" value="0" min="0" max="23" readonly>
                                                    <button type="button" class="step-btn" data-unit="hours" data-delta="1">+</button>
                                                </div>
                                            </div>
                                            <div class="expiration-unit">
                                                <span class="expiration-unit-label">Minutes</span>
                                                <div class="stepper">
                                                    <button type="button" class="step-btn" data-unit="minutes" data-delta="-1">−</button>
                                                    <input type="number" id="durationMinutes" class="step-input" value="0" min="0" max="59" readonly>
                                                    <button type="button" class="step-btn" data-unit="minutes" data-delta="1">+</button>
                                                </div>
                                            </div>
                                            <div class="expiration-unit">
                                                <span class="expiration-unit-label">Seconds</span>
                                                <div class="stepper">
                                                    <button type="button" class="step-btn" data-unit="seconds" data-delta="-1">−</button>
                                                    <input type="number" id="durationSeconds" class="step-input" value="0" min="0" max="59" readonly>
                                                    <button type="button" class="step-btn" data-unit="seconds" data-delta="1">+</button>
                                                </div>
                                            </div>
                                        </div>
                                        <div id="durationResult" class="expiration-result">
                                            <i class="fas fa-hourglass-half"></i>
                                            <span>Expires:</span>
                                            <strong id="durationResultValue"></strong>
                                            <span id="durationResultDuration">(7 days default)</span>
                                        </div>
                                    </div>
                                </div>

                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary" id="createLinkSubmitBtn">
                                        <i class="fas fa-link"></i> Create Share Link
                                    </button>
                                    <button type="button" class="btn btn-secondary" id="clearFormBtn">
                                        <i class="fas fa-times"></i> Cancel
                                    </button>
                                </div>
                            </form>
                        </div>

                        <div id="linkResultSection" class="section-card" style="display: none;">
                            <div class="section-card-header">
                                <div class="section-card-title">
                                    <i class="fas fa-link"></i>
                                    <span>Share Link Created</span>
                                </div>
                                <span class="section-card-badge" id="closeResultBtn">
                                    <i class="fas fa-times"></i>
                                </span>
                            </div>

                            <div class="result-body">
                                <p>Share this link with others:</p>
                                <div class="link-url-display" id="resultLinkUrl"></div>
                                <div id="resultViewOnceWarning" class="warning-text" style="display: none;">
                                    <strong>View Once Mode Active:</strong> Content will self‑destruct after
                                    <span id="resultSecondsValue">3</span> seconds!
                                </div>
                                <div id="resultPhotoInfo" class="result-photo-info" style="display: none;"></div>
                                <div class="info-text">The link contains only a unique ID – no personal information is exposed.</div>
                            </div>
                            <div class="result-actions">
                                <button class="btn btn-primary" id="copyResultLinkBtn"><i class="fas fa-copy"></i> Copy Link</button>
                                <button class="btn btn-primary" id="shareResultLinkBtn"><i class="fas fa-share-alt"></i> Share Link</button>
                            </div>
                        </div>
                    </div>

                    <!-- MY LINKS SECTION -->
                    <div class="share-section" id="links-section">
                        <div id="linksListContainer"></div>
                    </div>

                    <!-- ABOUT SECTION -->
                    <div class="share-section" id="about-section">
                    </div>
                    <div id="shareSuccess" class="share-message success" style="display: none;">
                        <i class="fas fa-check-circle"></i><span id="successMessage"></span>
                    </div>
                    <div id="shareError" class="share-message error" style="display: none;">
                        <i class="fas fa-exclamation-circle"></i><span id="errorMessage"></span>
                    </div>
                </div>
            </div>
        `;
    }

    // ========== RENDER LINKS LIST ==========
    async renderLinksList() {
        const container = document.getElementById('linksListContainer');
        if (!container) return;

        const links = Object.values(this.secureLinks);
        if (links.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-unlink empty-state-icon"></i>
                    <p>No share links created yet</p>
                    <button class="btn btn-primary" id="goToCreateBtn">Create Your First Link</button>
                </div>
            `;
            document.getElementById('goToCreateBtn')?.addEventListener('click', () => this.showSection('create'));
            return;
        }

        let html = '';
        const now = new Date();

        for (let i = 0; i < links.length; i++) {
            const link        = links[i];
            const rowNumber   = i + 1;
            const isExpired   = link.expiration && new Date(link.expiration) < now;
            const isDestroyed = link.isDestroyed === true;
            const isPending   = link.status === 'pending';
            const isInactive  = isPending || isExpired || isDestroyed;
            const secureUrl   = this.buildShareUrl(link.id);

            const createdDate = `${new Date(link.createdAt).toLocaleDateString()} ${new Date(link.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
            let expirationDisplay = 'Never';
            if (link.expiration) {
                const expDate = new Date(link.expiration);
                expirationDisplay = `${expDate.toLocaleDateString()} ${expDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
            }

            const photoCount = link.photoCount || 0;

            // Content type label — append photo count when multiple
            const hasText   = !!(link.textContent && link.textContent.trim());
            const hasPhotos = photoCount > 0;
            let contentTypeLabel = '—';
            let contentTypeIcon  = 'fa-minus';

            if (hasText && hasPhotos) { contentTypeLabel = 'Photo + Note'; contentTypeIcon = 'fa-photo-video'; }
            else if (hasText)         { contentTypeLabel = 'Note';         contentTypeIcon = 'fa-file-alt';    }
            else if (hasPhotos)       { contentTypeLabel = 'Photo';        contentTypeIcon = 'fa-image';       }

            if (photoCount > 1) {
                contentTypeLabel += `(${photoCount})`;
            }

            // Tint tokens (mirrors credential preview card)
            const headerColor    = isInactive ? 'var(--danger)'        : 'var(--primary)';
            const headerBg     = isInactive ? 'rgba(239, 68, 68, 0.1)' : 'rgba(33, 158, 188, 0.06);';
            const headerBorder = isInactive ? 'rgba(239,68,68,0.2)'  : 'rgba(255,255,255,0.1)';
            const cellBg       = isInactive ? 'rgba(239,68,68,0.05)' : 'rgba(255,255,255,0.02)';
            const cellBorder   = isInactive ? 'rgba(239,68,68,0.2)'  : 'rgba(255,255,255,0.06)';
            const textColor    = isInactive ? 'var(--danger)'        : 'var(--f-label)';

            // Status pill (only show for non-active states)
            let statusPill = '';
            if (isPending) {
                statusPill = `<span class="link-status-pill link-status-pending"><i class="fas fa-clock"></i><span>Pending</span></span>`;
            } else if (isExpired) {
                statusPill = `<span class="link-status-pill link-status-expired"><i class="fas fa-calendar-times"></i><span>Expired</span></span>`;
            } else if (isDestroyed) {
                statusPill = `<span class="link-status-pill link-status-destroyed"><i class="fas fa-trash-alt"></i><span>Destroyed</span></span>`;
            }

            // Feature badges
            let featureBadges = '';
            if (link.hasPassword)     featureBadges += `<span class="link-badge badge-password"><i class="fas fa-lock" style="color: ${textColor};"></i> Protected</span>`;
            if (link.viewOnce)        featureBadges += `<span class="link-badge badge-viewonce"><i class="fas fa-eye-slash" style="color: ${textColor};"></i> View Once</span>`;
            if (link.maxUniqueViewers) featureBadges += `<span class="link-badge badge-viewer-limit"><i class="fas fa-users" style="color: ${textColor};"></i> ${link.uniqueVisitors || 0}/${link.maxUniqueViewers} viewers</span>`;
            if (link.watermarkText)   featureBadges += `<span class="link-badge badge-watermark"><i class="fas fa-copyright" style="color: ${textColor};"></i> Watermarked</span>`;

            const urlSafe = this.escapeHtml(secureUrl);

            html += `
                <div class="link-preview-card" data-link-id="${link.id}">
                    <!-- ===== Row Header ===== -->
                    <div class="link-preview-header" style="background: ${headerBg}; border: 1px solid ${headerBorder};">
                        <div class="link-preview-title-section">
                            <div class="link-preview-number" style="color: ${headerColor};">${rowNumber}.</div>
                            <div class="link-preview-service">
                                <i class="fas fa-share-alt" style="color: ${headerColor};"></i>
                                <span style="color: ${headerColor};">${this.escapeHtml(link.title)}</span>
                            </div>
                            ${statusPill}
                        </div>
                        <div class="link-preview-actions">
                            <button class="link-action-btn edit-link-btn" data-id="${link.id}" ${isExpired || isDestroyed || isPending ? 'disabled' : ''} title="Edit Link">
                                <i class="fas fa-pen" style="color: ${headerColor};"></i>
                            </button>
                            <button class="link-action-btn share-link-btn" data-url="${urlSafe}" data-title="${this.escapeHtml(link.title)}" ${isExpired || isDestroyed || isPending ? 'disabled' : ''} title="Share Link">
                                <i class="fas fa-share-alt" style="color: ${headerColor};"></i>
                            </button>
                            <button class="link-action-btn copy-link-btn" data-url="${urlSafe}" ${isExpired || isDestroyed || isPending ? 'disabled' : ''} title="Copy Link">
                                <i class="fas fa-link" style="color: ${headerColor};"></i>
                            </button>
                            <button class="link-action-btn toggle-status-btn" data-id="${link.id}" data-status="${link.status || 'active'}" ${isExpired || isDestroyed ? 'disabled' : ''} title="${isExpired || isDestroyed || isPending ? 'Activate' : 'Pause'}">
                                <i class="fas ${isPending ? 'fa-play-circle' : 'fa-pause-circle'}" style="color: ${headerColor};"></i>
                            </button>
                            <button class="link-action-btn delete-link-btn" data-id="${link.id}" title="Delete Link">
                                <i class="fas fa-trash" style="color: ${headerColor};"></i>
                            </button>
                        </div>
                    </div>

                    <!-- ===== Row Fields (2-col grid) ===== -->
                    <div class="link-preview-grid"
                        style="border: 1px solid ${cellBorder}; background: ${cellBg}; border-radius: 0 0 4px 4px; overflow: hidden;">
                        <!-- Type (left) -->
                        <div class="link-preview-field">
                            <i class="fas fa-calendar-alt" style="color: ${textColor};"></i>
                            <span class="link-field-label" style="color: ${textColor};">Created:</span>
                            <span class="link-field-value" style="color: ${textColor};">${createdDate}</span>
                        </div>       
                        <!-- Created (right) -->
                        <div class="link-preview-field">
                            <i class="fas ${contentTypeIcon}" style="color:${textColor};"></i>
                            <span class="link-field-label" style="color: ${textColor};">Type:</span>
                            <span class="link-field-value" style="color: ${textColor};">${contentTypeLabel}</span>
                        </div>
                        <!-- Views (left) -->
                        <div class="link-preview-field">
                            <i class="fas fa-clock" style="color: ${textColor};"></i>
                            <span class="link-field-label" style="color: ${textColor};">Expires:</span>
                            <span class="link-field-value" style="color: ${isExpired ? 'var(--danger)' : textColor};">${expirationDisplay}</span>
                        </div>
                        <!-- Expires (right) -->
                        <div class="link-preview-field">
                            <i class="fas fa-eye" style="color: ${textColor};"></i>
                            <span class="link-field-label" style="color: ${textColor};">Views:</span>
                            <span class="link-field-value" style="color: ${textColor};">${link.views || 0}</span>
                        </div>
                        <!-- Features (full-width) -->
                        <div class="link-preview-field" style="grid-column: 1 / -1;">
                            <i class="fas fa-tags" style="color: ${textColor};"></i>
                            <span class="link-field-label" style="color: ${textColor};">Features:</span>
                            <div class="link-preview-badges" style="color: ${textColor};">
                                ${featureBadges || '<span style="opacity: 0.6; font-style: italic; font-size: 0.7rem;">No features enabled</span>'}
                            </div>
                        </div>

                        <!-- Delete confirmation (unchanged) -->
                        <div class="link-preview-delete" id="deleteSection_${link.id}" style="display: none;">
                            <div class="warning-text">This action cannot be undone. The link will be permanently removed.</div>
                            <div class="delete-buttons">
                                <button class="btn btn-secondary cancel-delete-btn" data-id="${link.id}">Cancel</button>
                                <button class="btn btn-danger confirm-delete-btn" data-id="${link.id}">Delete Permanently</button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        container.innerHTML = html;
        this.attachLinkEventListeners(container);
    }

    attachLinkEventListeners(container) {
        container.querySelectorAll('.copy-link-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation();
                await this.copyToClipboard(btn.getAttribute('data-url'));
                this.showSuccess('Link copied!');
            };
        });

        container.querySelectorAll('.edit-link-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation();
                await this.editLink(btn.getAttribute('data-id'));
            };
        });

        container.querySelectorAll('.share-link-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation();
                await this.shareLink(btn.getAttribute('data-url'), btn.getAttribute('data-title') || 'Shared Content');
            };
        });

        container.querySelectorAll('.toggle-status-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation();
                await this.toggleLinkStatus(btn.getAttribute('data-id'));
                this.renderLinksList();
            };
        });

        container.querySelectorAll('.delete-link-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                this.toggleDeleteSection(btn.getAttribute('data-id'));
            };
        });

        container.querySelectorAll('.cancel-delete-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                this.hideDeleteSection(btn.getAttribute('data-id'));
            };
        });

        container.querySelectorAll('.confirm-delete-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation();
                await this.deleteLink(btn.getAttribute('data-id'));
                this.showSuccess('Link deleted');
                this.renderLinksList();
            };
        });
    }

    toggleDeleteSection(linkId) {
        const section = document.getElementById(`deleteSection_${linkId}`);
        if (!section) return;
        section.style.display = section.style.display === 'none' ? 'block' : 'none';
    }

    hideDeleteSection(linkId) {
        const section = document.getElementById(`deleteSection_${linkId}`);
        if (section) section.style.display = 'none';
    }

    showResultSection(linkData, secureUrl, contentType, photoCount) {
        const resultSection = document.getElementById('linkResultSection');
        if (!resultSection) return;

        resultSection.setAttribute('data-share-title', linkData.title || 'Shared Content');

        const linkUrlEl         = document.getElementById('resultLinkUrl');
        const viewOnceWarningEl = document.getElementById('resultViewOnceWarning');
        const photoInfoEl       = document.getElementById('resultPhotoInfo');
        const secondsSpan       = document.getElementById('resultSecondsValue');

        if (linkUrlEl) linkUrlEl.textContent = secureUrl;

        if (viewOnceWarningEl && linkData.viewOnce) {
            viewOnceWarningEl.style.display = 'block';
            if (secondsSpan) secondsSpan.textContent = linkData.viewOnceSeconds || 3;
        } else if (viewOnceWarningEl) {
            viewOnceWarningEl.style.display = 'none';
        }

        if (photoInfoEl && contentType === 'photos') {
            photoInfoEl.style.display = 'block';
            photoInfoEl.innerHTML = `
                <div class="photo-share-info">
                    <i class="fas fa-images"></i>
                    <span>${photoCount} photo${photoCount !== 1 ? 's' : ''} shared</span>
                </div>
            `;
        } else if (photoInfoEl) {
            photoInfoEl.style.display = 'none';
        }

        resultSection.style.display = 'block';
        resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    hideResultSection() {
        const resultSection = document.getElementById('linkResultSection');
        if (resultSection) resultSection.style.display = 'none';
    }

    attachResultEvents() {
        const closeResult = () => this.hideResultSection();
        document.getElementById('closeResultBtn')?.addEventListener('click', closeResult);
        document.getElementById('copyResultLinkBtn')?.addEventListener('click', async () => {
            const linkUrl = document.getElementById('resultLinkUrl')?.textContent;
            if (linkUrl) {
                await this.copyToClipboard(linkUrl);
                this.showSuccess('Link copied!');
                setTimeout(() => this.hideResultSection(), 1500);
            }
        });

        document.getElementById('shareResultLinkBtn')?.addEventListener('click', async () => {
            const resultSection = document.getElementById('linkResultSection');
            const linkUrl = document.getElementById('resultLinkUrl')?.textContent;
            const linkTitle = resultSection?.getAttribute('data-share-title') || 'Shared Content';
            if (linkUrl) {
                await this.shareLink(linkUrl, linkTitle);
                setTimeout(() => this.hideResultSection(), 1500);
            }
        });
    }

    togglePasswordField(show) {
        const group = document.getElementById('passwordFieldGroup');
        if (group) group.style.display = show ? 'block' : 'none';
        const input = document.getElementById('linkPassword');
        if (input && !show) input.value = '';
    }

    // ========== HANDLE CREATE / UPDATE LINK ==========
    async handleCreateLink(e) {
        e.preventDefault();

        const title             = document.getElementById('linkTitle')?.value.trim();
        const textContent       = document.getElementById('linkContent')?.value;
        const passwordProtection = document.getElementById('passwordProtectionToggle')?.checked || false;
        let password            = document.getElementById('linkPassword')?.value || '';
        
        // ===== EPHEMERAL ACCESS (combined) =====
        const ephemeralEnabled = document.getElementById('ephemeralToggle')?.checked || false;
        let viewOnce = false;
        let viewOnceSeconds = 3;
        let maxUniqueViewers = null;

        if (ephemeralEnabled) {
            const raw = parseInt(document.getElementById('maxViewersInput')?.value, 10);
            if (!raw || raw < 1 || raw > 1000) {
                this.showError('Max unique viewers must be between 1 and 1000');
                return;
            }
            maxUniqueViewers = raw;

            viewOnce = document.getElementById('viewOnceToggle')?.checked || false;
            if (viewOnce) {
                const slider = document.getElementById('viewOnceSecondsSlider');
                viewOnceSeconds = slider ? parseInt(slider.value, 10) : 3;
            }
        }


        const watermarkEnabled = (document.getElementById('watermarkToggle')?.checked || false) && this.selectedPhotoIds.size > 0;
        const watermarkText    = watermarkEnabled
            ? (document.getElementById('watermarkText')?.value.trim() || 'Confidential')
            : null;

        const linkStatus = 'active';

        // ===== EXPIRATION =====
// Toggle OFF → default 7 days
// Toggle ON  → use the duration picker (0 → still 7 days default)
const expirationEnabled = document.getElementById('expirationToggle')?.checked || false;
const nowTime           = Date.now();
const durationTotal     = expirationEnabled ? this.getDurationTotal() : 0;

if (expirationEnabled && durationTotal > 7 * 86400) {
    this.showError('Duration cannot exceed 7 days');
    return;
}

let expiration;
if (this.editMode && this.currentEditLinkId && durationTotal === 0) {
    // Editing & no custom duration → preserve the existing expiration
    const existing = this.secureLinks[this.currentEditLinkId];
    expiration = existing?.expiration
        || this._toLocalDatetimeString(new Date(nowTime + 7 * 86400 * 1000));
} else {
    // Fresh link (or edit with a custom duration) → 7 days default fallback
    const effectiveTotal = durationTotal > 0 ? durationTotal : 7 * 86400;
    expiration = this._toLocalDatetimeString(
        new Date(nowTime + effectiveTotal * 1000)
    );
}

        if (!title || title.length < 3) {
            this.showError('Title must be at least 3 characters');
            return;
        }
        if (title.length > 24) {
            this.showError('Title is too long (max 24 characters)');
            return;
        }
                if (textContent && textContent.length > 50000) {
            this.showError('Text is too long. Maximum 50000 characters.');
            return;
        }

        // ===== REQUIRED: at least text OR photos =====
        const hasText   = !!(textContent && textContent.trim().length > 0);
        const hasPhotos = this.selectedPhotoIds.size > 0;

        if (!hasText && !hasPhotos) {
            this.showError('Please add a note or at least one photo before creating a link.');
            // Auto-open the Content section so the user can fix it right away
            this.showShareSection('content');
            return;
        }

        let finalPassword = null;
        let hasPassword   = false;

        if (passwordProtection) {
            const isEdit = this.editMode && this.currentEditLinkId;
            const existing = isEdit ? this.secureLinks[this.currentEditLinkId] : null;

            if (isEdit && existing && existing.hasPassword && (!password || password.length === 0)) {
                finalPassword = existing.password;
                hasPassword   = true;
            } else {
                if (!password || password.length < 4) {
                    this.showError('Password must be at least 4 characters');
                    return;
                }
                finalPassword = password;
                hasPassword   = true;
            }
        }

        const submitBtn = document.getElementById('createLinkSubmitBtn');
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-hourglass-start"></i> Processing...';

        try {
            const photoIds = Array.from(this.selectedPhotoIds);

            const progress = (done, total) => {
                if (submitBtn) {
                    submitBtn.innerHTML = `<i class="fas fa-hourglass-start"></i> Processing photo ${done}/${total}...`;
                }
            };

            if (this.editMode && this.currentEditLinkId) {
                // Update path
                await this.updateShareLink(
                    this.currentEditLinkId, title, textContent, photoIds,
                    finalPassword, hasPassword, expiration, viewOnce,
                    viewOnceSeconds, linkStatus, watermarkText,
                    maxUniqueViewers,               // <-- NEW
                    { onProgress: progress }
                );
                this.hideResultSection();
                this.showSuccess('Share link updated successfully!');
                this.renderLinksList();
                this.cancelEdit();
            } else {
                // Create path
                const result = await this.createShareLink(
                    title, textContent, photoIds, finalPassword, hasPassword,
                    expiration, viewOnce, viewOnceSeconds, linkStatus, watermarkText,
                    maxUniqueViewers,               // <-- NEW
                    { onProgress: progress }
                );
                this.hideResultSection();
                this.showResultSection(result.linkData, result.secureUrl, 'mixed', result.linkData.photoCount);
                this.showSuccess('Share link created successfully!');
                this.clearForm();
                this.renderLinksList();
            }
        } catch (error) {
            console.error('Link operation error:', error);
            this.showError(error.message || 'Operation failed');
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = this.editMode
                ? '<i class="fas fa-save"></i> Update Link'
                : '<i class="fas fa-link"></i> Create Share Link';
        }
    }

    clearForm() {
        const titleEl = document.getElementById('linkTitle');
        const contentEl = document.getElementById('linkContent');
        const pwEl = document.getElementById('linkPassword');
        if (titleEl) titleEl.value = '';
        if (contentEl) contentEl.value = '';
        if (pwEl) pwEl.value = '';

        const ephemeralToggle    = document.getElementById('ephemeralToggle');
        const ephemeralContainer = document.getElementById('ephemeralContainer');
        if (ephemeralToggle)    ephemeralToggle.checked = false;
        if (ephemeralContainer) ephemeralContainer.style.display = 'none';

        const maxViewersInput = document.getElementById('maxViewersInput');
        if (maxViewersInput) maxViewersInput.value = '1';

        const wmToggle = document.getElementById('watermarkToggle');
        const wmContainer = document.getElementById('watermarkTextContainer');
        const wmText = document.getElementById('watermarkText');
        if (wmToggle) wmToggle.checked = false;
        if (wmContainer) wmContainer.style.display = 'none';
        if (wmText) wmText.value = 'Confidential';

        // Reset expiration toggle → default 7 days
        const expirationToggle    = document.getElementById('expirationToggle');
        const expirationContainer = document.getElementById('expirationContainer');
        if (expirationToggle)    expirationToggle.checked = false;
        if (expirationContainer) expirationContainer.style.display = 'none';

        // Reset duration picker → result box falls back to "7 days default"
        this.setDurationValues({});

        const passwordToggle = document.getElementById('passwordProtectionToggle');
        if (passwordToggle) {
            passwordToggle.checked = false;
            this.togglePasswordField(false);
        }

        const viewOnceToggle    = document.getElementById('viewOnceToggle');
        const secondsSlider     = document.getElementById('viewOnceSecondsSlider');
        if (viewOnceToggle)    viewOnceToggle.checked = false;
        if (secondsSlider) {
            secondsSlider.value = '3';
            secondsSlider.disabled = true;  // disabled since toggle is off
        }

        this.selectedPhotoIds.clear();
        this.availablePhotos = [];
        this.updatePhotoUI();
        this.updateEphemeralSummary();
    }

async updateShareLink(linkId, title, textContent, photoIds, password, hasPassword,
                expiration, viewOnce, viewOnceSeconds, status, watermarkText = null,
                maxUniqueViewers = null, options = {}) {
    const existingLink = this.secureLinks[linkId];
    if (!existingLink) throw new Error('Link not found');

    // Compare the *ordered* photo-id list to what's already in the DB.
    const oldIds = (existingLink.photos || []).map(p => p.id);
    const newIds = Array.from(photoIds);
    const photosChanged =
        !Array.isArray(existingLink.photos) ||        // never loaded → be safe, rewrite
        oldIds.length !== newIds.length ||
        oldIds.some((id, i) => id !== newIds[i]);

    // Only rebuild the photos[] payload if the selection actually changed.
    let photos = existingLink.photos || [];
    if (photosChanged) {
        photos = await this.buildPhotosForStorage(newIds, options.onProgress);
    }

    const updateData = {
        title,
        textContent: textContent || '',
        photoCount: newIds.length,
        password,
        hasPassword,
        expiration: expiration || null,
        viewOnce,
        viewOnceSeconds: viewOnce ? viewOnceSeconds : null,
        status,
        updatedAt: new Date().toISOString(),
        watermarkText,
        maxUniqueViewers: maxUniqueViewers || null,
    };

    try {
        // Always cheap — one small meta write.
        await this.shareDB.ref(`shareLinks/${linkId}`).update(updateData);

        // Only touch sharePhotos when the photos really changed.
        if (photosChanged) {
            await this.shareDB.ref(`sharePhotos/${linkId}`).remove();
            for (let i = 0; i < photos.length; i++) {
                await this.shareDB.ref(`sharePhotos/${linkId}/${i}`).set(photos[i]);
            }
        }
    } catch (error) {
        console.error('Failed to update link:', error);
        throw new Error(`Could not update link: ${error.message}`);
    }

    this.secureLinks[linkId] = {
        ...existingLink,
        ...updateData,
        photos
    };
    return this.secureLinks[linkId];
}

    // ========== EDIT LINK ==========
async editLink(linkId) {
    const link = this.secureLinks[linkId];
    if (!link) { this.showError('Link not found'); return; }

    const now = new Date();
    const isExpired = link.expiration && new Date(link.expiration) < now;
    if (link.isDestroyed || isExpired || link.status === 'pending') {
        this.showError('Cannot edit expired, destroyed, or paused links');
        return;
    }

    let linkWithPhotos = { ...link, photos: [] };
    if (link.photoCount > 0) {
        try {
            const photosSnap = await this.shareDB.ref(`sharePhotos/${linkId}`).once('value');
            linkWithPhotos.photos = Object.values(photosSnap.val() || {});
            // NEW — cache so updateShareLink can diff against it
            this.secureLinks[linkId].photos = linkWithPhotos.photos;
        } catch (err) {
            console.error('[Share] Could not load photos:', err);
        }
    }

    this.showSection('create');
    await new Promise(r => setTimeout(r, 100));

    this.editMode = true;
    this.currentEditLinkId = linkId;
    this.setEditModeUI(true);
    this.populateEditForm(linkWithPhotos);   // ← pass the version with photos
    document.getElementById('createLinkForm')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

    populateEditForm(link) {
        const titleInput = document.getElementById('linkTitle');
        if (titleInput) titleInput.value = link.title || '';

        const contentTextarea = document.getElementById('linkContent');
        if (contentTextarea) contentTextarea.value = link.textContent || '';

        const passwordToggle = document.getElementById('passwordProtectionToggle');
        const passwordInput = document.getElementById('linkPassword');
        if (passwordToggle) {
            passwordToggle.checked = link.hasPassword || false;
            this.togglePasswordField(link.hasPassword || false);
            if (passwordInput) {
                passwordInput.value = link.password || '';
                passwordInput.placeholder = 'Min. 4 characters';
            }
        }

        // ===== EPHEMERAL ACCESS (combined) =====
        const ephemeralToggle    = document.getElementById('ephemeralToggle');
        const ephemeralContainer = document.getElementById('ephemeralContainer');
        const maxViewersInput    = document.getElementById('maxViewersInput');
        const viewOnceToggle = document.getElementById('viewOnceToggle');
        if (viewOnceSlider && viewOnceToggle) {
            viewOnceSlider.disabled = !viewOnceToggle.checked;
        }
            const secondsSlider      = document.getElementById('viewOnceSecondsSlider');
        const secondsDisplay     = document.getElementById('secondsValueDisplay');

        // A link is "ephemeral" if either limit was set
        const isEphemeral = !!(link.viewOnce || link.maxUniqueViewers);

        if (ephemeralToggle) {
            ephemeralToggle.checked = isEphemeral;
            if (ephemeralContainer) ephemeralContainer.style.display = isEphemeral ? 'block' : 'none';
        }
        if (maxViewersInput) {
            maxViewersInput.value = link.maxUniqueViewers || 1;
        }
        if (viewOnceToggle) {
            viewOnceToggle.checked = link.viewOnce || false;
        }
        if (secondsSlider) {
            const sec = link.viewOnceSeconds || 3;
            secondsSlider.value = sec;
            if (secondsDisplay) secondsDisplay.textContent = sec;
        }

        

        const watermarkToggle = document.getElementById('watermarkToggle');
        const watermarkTextInput = document.getElementById('watermarkText');
        const watermarkContainer = document.getElementById('watermarkTextContainer');
        if (watermarkToggle && watermarkTextInput && watermarkContainer) {
            const hasWM = link.watermarkText && link.watermarkText.length > 0;
            watermarkToggle.checked = hasWM;
            watermarkContainer.style.display = hasWM ? 'block' : 'none';
            watermarkTextInput.value = hasWM ? link.watermarkText : 'Confidential';
        }

        // ===== EXPIRATION (edit mode) =====
        // Reflect the link's existing expiration in the toggle + picker.
        // - Has a future expiration → toggle ON, duration pre-filled with
        //   the remaining time (capped at 7 days) so the user sees what's set.
        // - No expiration (or already expired) → toggle OFF.
        //
        // Saving while ON  → resets expiration to "now + remaining" (≈ same)
        // Saving while OFF → preserves the original expiration exactly
        const expirationToggle    = document.getElementById('expirationToggle');
        const expirationContainer = document.getElementById('expirationContainer');

        if (link.expiration) {
            const remainingMs = new Date(link.expiration).getTime() - Date.now();

            if (remainingMs > 0) {
                // Convert to whole seconds, cap at 7 days (the picker's max)
                const remainingSec = Math.min(Math.floor(remainingMs / 1000), 7 * 86400);
                const days    = Math.floor(remainingSec / 86400);
                const hours   = Math.floor((remainingSec % 86400) / 3600);
                const minutes = Math.floor((remainingSec % 3600) / 60);
                const seconds = remainingSec % 60;

                if (expirationToggle)    expirationToggle.checked = true;
                if (expirationContainer) expirationContainer.style.display = 'block';

                // Must be after toggle.checked=true so updateDurationPreview()
                // reads the correct enabled state
                this.setDurationValues({ days, hours, minutes, seconds });
            } else {
                // Expired (editLink should have blocked this, but be safe)
                if (expirationToggle)    expirationToggle.checked = false;
                if (expirationContainer) expirationContainer.style.display = 'none';
                this.setDurationValues({});
            }
        } else {
            // No expiration recorded
            if (expirationToggle)    expirationToggle.checked = false;
            if (expirationContainer) expirationContainer.style.display = 'none';
            this.setDurationValues({});
        }

        this.selectedPhotoIds.clear();
        this.availablePhotos = [];

        if (link.photos && link.photos.length) {
            this.availablePhotos = link.photos.map(p => ({
                id: p.id,
                name: p.name || 'Untitled',
                url: p.url || p.dataUrl,
                dataUrl: p.dataUrl || p.url,
                size: p.size || 0,
                date: p.date || new Date().toISOString(),
                description: p.description || '',
                source: p.source || 'library'   // ← NEW
            }));
            for (const p of this.availablePhotos) this.selectedPhotoIds.add(p.id);
        }

        setTimeout(() => this.updatePhotoUI(), 50);
        // Auto-expand Content and Photos sections so the user sees what they're editing
        this.showShareSection('content');
        this.updateEphemeralSummary();
    }

    renderPhotoSelectionGrid() {
        const gridContainer = document.getElementById('photoSelectionGrid');
        if (!gridContainer) return;

        gridContainer.innerHTML = this.availablePhotos.map(photo => `
            <div class="share-photo-card ${this.selectedPhotoIds.has(photo.id) ? 'selected' : ''}" data-photo-id="${photo.id}" data-source="${photo.source || 'library'}">
                <div class="share-photo-thumbnail">
                    <img src="${photo.url}" alt="${this.escapeHtml(photo.name)}" loading="lazy">
                    <div class="share-photo-overlay">
                        <input type="checkbox" class="share-photo-checkbox" ${this.selectedPhotoIds.has(photo.id) ? 'checked' : ''}>
                    </div>
                </div>
                <div class="share-photo-info">
                    <span class="share-photo-name">${this.escapeHtml((photo.name || '').substring(0, 20))}</span>
                </div>
            </div>
        `).join('');

        gridContainer.querySelectorAll('.share-photo-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.type !== 'checkbox') {
                    this.togglePhotoSelection(card.dataset.photoId);
                }
            });
            const checkbox = card.querySelector('.share-photo-checkbox');
            if (checkbox) {
                checkbox.addEventListener('change', (e) => {
                    e.stopPropagation();
                    const photoId = card.getAttribute('data-photo-id');
                    if (checkbox.checked) this.selectedPhotoIds.add(photoId);
                    else this.selectedPhotoIds.delete(photoId);
                    this.updatePhotoUI();
                });
            }
        });
    }

    setEditModeUI(isEditing) {
        // Swap section header between Create / Update
        const navIcon  = document.getElementById('shareNavIcon');
        const navTitle = document.getElementById('shareNavTitle');

        if (navIcon && navTitle) {
            if (isEditing) {
                navIcon.className  = 'fas fa-edit';
                navTitle.textContent = 'Update Link';
            } else {
                navIcon.className  = 'fas fa-plus-circle';
                navTitle.textContent = 'Create';
            }
        }
        const submitBtn = document.getElementById('createLinkSubmitBtn');
        const cancelEditBtn = document.getElementById('cancelEditBtn');

        if (isEditing) {
            if (submitBtn) {
                submitBtn.innerHTML = '<i class="fas fa-save"></i> Update Link';
                submitBtn.classList.add('btn-edit-mode');
            }
            if (!cancelEditBtn) {
                const formActions = document.querySelector('#createLinkForm .form-actions');
                if (formActions) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'cancelEditBtn';
                    btn.className = 'btn btn-secondary';
                    btn.innerHTML = '<i class="fas fa-times"></i> Cancel Edit';
                    btn.addEventListener('click', () => this.cancelEdit());
                    formActions.appendChild(btn);
                }
            } else {
                cancelEditBtn.style.display = 'inline-flex';
            }
        } else {
            if (submitBtn) {
                submitBtn.innerHTML = '<i class="fas fa-link"></i> Create Share Link';
                submitBtn.classList.remove('btn-edit-mode');
            }
            if (cancelEditBtn) cancelEditBtn.style.display = 'none';
            this.clearForm();
        }
    }

    cancelEdit() {
        this.editMode = false;
        this.currentEditLinkId = null;
        this.setEditModeUI(false);
        this.availablePhotos = [];
        this.selectedPhotoIds.clear();
        this.updatePhotoUI();
        this.hideShareSection('content');
    }

    // ========== PHOTO UPLOAD (direct from device) ==========
    async handlePhotoUpload(fileList) {
        if (!fileList || !fileList.length) return;

        const MAX_INPUT_MB  = 25;               // reject absurdly large originals
        const MAX_INPUT_BYTES = MAX_INPUT_MB * 1024 * 1024;

        const allFiles = Array.from(fileList);
        const imageFiles = allFiles.filter(f => f.type && f.type.startsWith('image/'));

        if (!imageFiles.length) {
            this.showError('Please select image files only.');
            return;
        }

        const tooBig = imageFiles.filter(f => f.size > MAX_INPUT_BYTES);
        const usable = imageFiles.filter(f => f.size <= MAX_INPUT_BYTES);

        if (!usable.length) {
            this.showError(`All selected files exceed ${MAX_INPUT_MB} MB.`);
            return;
        }

        // ===== MAX PHOTOS PER LINK =====
        const MAX_PHOTOS = 5;
        const currentCount = this.availablePhotos.length;

        if (currentCount >= MAX_PHOTOS) {
            this.showError(`You can add up to ${MAX_PHOTOS} photos per link.`);
            return;
        }

        const remainingSlots = MAX_PHOTOS - currentCount;
        const filesToProcess = usable.slice(0, remainingSlots);
        const skippedForLimit = usable.length - filesToProcess.length;

        const uploadBtn = document.getElementById('uploadPhotosBtn');
        const originalBtnHtml = uploadBtn ? uploadBtn.innerHTML : '';

        let added = 0;
        for (let i = 0; i < filesToProcess.length; i++) {
            const file = filesToProcess[i];

            if (uploadBtn) {
                uploadBtn.innerHTML =
                    `<i class="fas fa-spinner fa-spin"></i> Processing ${i + 1}/${filesToProcess.length}...`;
            }

            try {
                // Compress BEFORE storing — 1200px / JPEG 0.75 keeps DB payloads small
                const dataUrl = await this.compressBlobToDataUrl(file, 1200, 0.75);
                const id      = 'upload_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);

                this.availablePhotos.unshift({
                    id,
                    name:        file.name || 'upload.jpg',
                    url:         dataUrl,   // base64 data URI
                    dataUrl,                // explicit field (base64)
                    size:        file.size,
                    date:        new Date().toISOString(),
                    description: '',
                    source:      'upload'
                });
                this.selectedPhotoIds.add(id);
                added++;
            } catch (err) {
                console.error('Upload conversion failed:', err);
                this.showError(`Could not process ${file.name || 'file'}.`);
            }
        }

        if (uploadBtn) uploadBtn.innerHTML = originalBtnHtml;
        if (tooBig.length) {
            this.showError(`${tooBig.length} file(s) exceed ${MAX_INPUT_MB} MB and were skipped.`);
        }
        if (skippedForLimit > 0) {
            this.showError(
                `Only ${MAX_PHOTOS} photos allowed per link. ` +
                `${skippedForLimit} file(s) were skipped.`
            );
        }

        if (added > 0) {
            this.updatePhotoUI();
            this.showSuccess(`${added} photo(s) uploaded.`);
        }
    }

    // ========== SHARE LINK ==========
    async shareLink(url, title = 'Shared Content') {
        if (navigator.share) {
            try {
                await navigator.share({
                    title, text: 'Check out this shared content!', url
                });
                this.showSuccess('Shared successfully!');
                return true;
            } catch (error) {
                if (error.name !== 'AbortError') return this.fallbackShareCopy(url);
                return false;
            }
        }
        return this.fallbackShareCopy(url);
    }

    async fallbackShareCopy(url) {
        const copied = await this.copyToClipboard(url);
        if (copied) this.showSuccess('Link copied to clipboard! (Share not supported on this device)');
        else this.showError('Could not copy link. Please copy manually.');
        return copied;
    }

    // ========== UI HELPERS ==========
    showSuccess(message) {
        const successEl = document.getElementById('shareSuccess');
        const messageEl = document.getElementById('successMessage');
        if (successEl && messageEl) {
            messageEl.textContent = message;
            successEl.style.display = 'flex';
            setTimeout(() => { successEl.style.display = 'none'; }, 3000);
        }
    }

    showError(message) {
        const errorEl = document.getElementById('shareError');
        const messageEl = document.getElementById('errorMessage');
        if (errorEl && messageEl) {
            messageEl.textContent = message;
            errorEl.style.display = 'flex';
            setTimeout(() => { errorEl.style.display = 'none'; }, 5000);
        }
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    async copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (error) {
            console.error('Copy failed:', error);
            return false;
        }
    }

    showSection(section) {
        document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
        document.querySelector(`.nav-item[data-section="${section}"]`)?.classList.add('active');

        document.querySelectorAll('.share-section').forEach(el => el.classList.remove('active'));
        document.getElementById(`${section}-section`)?.classList.add('active');

        if (section === 'links') {
            this.renderLinksList();
        }
        if (section === 'create') this.updatePhotoUI();
    }

    setupEventListeners() {
        // ===== SECTION NAVIGATION =====
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', () => this.showSection(item.getAttribute('data-section')));
        });

        // ===== PHOTO UPLOAD =====
        document.getElementById('uploadPhotosBtn')?.addEventListener('click', () => {
            document.getElementById('uploadPhotosInput')?.click();
        });

        document.getElementById('uploadPhotosInput')?.addEventListener('change', (e) => {
            this.handlePhotoUpload(e.target.files);
            e.target.value = '';   // allow re-selecting the same file
        });

        // ===== CREATE / CLEAR FORM =====
        document.getElementById('createLinkForm')
            ?.addEventListener('submit', (e) => this.handleCreateLink(e));

        document.getElementById('clearFormBtn')?.addEventListener('click', () => {
            if (this.editMode) this.cancelEdit();
            else               this.clearForm();
        });

        // ===== RESULT SECTION BUTTONS =====
        this.attachResultEvents();

        // ===== PASSWORD PROTECTION =====
        document.getElementById('passwordProtectionToggle')?.addEventListener('change', (e) =>
            this.togglePasswordField(e.target.checked)
        );

        document.querySelectorAll('.toggle-password-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.getAttribute('data-target');
                const input    = document.getElementById(targetId);
                if (!input) return;
                const type = input.type === 'password' ? 'text' : 'password';
                input.type = type;
                const icon = btn.querySelector('i');
                if (icon) icon.className = type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
            });
        });

        // ===== EXPIRATION — DURATION PICKER (collapsible clock-style) =====
        // +/- buttons on each unit (days / hours / minutes / seconds)
        document.querySelectorAll('.step-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const unit  = btn.getAttribute('data-unit');
                const delta = parseInt(btn.getAttribute('data-delta'), 10);
                this.adjustDuration(unit, delta);
            });
        });


        // ===== WATERMARK =====
        const watermarkToggle    = document.getElementById('watermarkToggle');
        const watermarkContainer = document.getElementById('watermarkTextContainer');
        if (watermarkToggle && watermarkContainer) {
            watermarkToggle.addEventListener('change', (e) => {
                watermarkContainer.style.display = e.target.checked ? 'block' : 'none';
            });
        }

        // ===== EXPIRATION (custom toggle) =====
        const expirationToggle    = document.getElementById('expirationToggle');
        const expirationContainer = document.getElementById('expirationContainer');
        if (expirationToggle && expirationContainer) {
            expirationToggle.addEventListener('change', (e) => {
                expirationContainer.style.display = e.target.checked ? 'block' : 'none';
                this.updateDurationPreview();
            });
        }

        // ===== EPHEMERAL ACCESS (combined) =====
        const ephemeralToggle    = document.getElementById('ephemeralToggle');
        const ephemeralContainer = document.getElementById('ephemeralContainer');
        if (ephemeralToggle && ephemeralContainer) {
            ephemeralToggle.addEventListener('change', (e) => {
                ephemeralContainer.style.display = e.target.checked ? 'block' : 'none';
            });
        }

        const secondsSlider = document.getElementById('viewOnceSecondsSlider');
        if (secondsSlider) {
            secondsSlider.addEventListener('input', () => {
                const display = document.getElementById('secondsValueDisplay');
                if (display) display.textContent = secondsSlider.value;
            });
        }

        // ===== VIEW ONCE SLIDER ENABLE/DISABLE =====
        const viewOnceToggle = document.getElementById('viewOnceToggle');
        const viewOnceSlider = document.getElementById('viewOnceSecondsSlider');

        if (viewOnceToggle && viewOnceSlider) {
            // Sync initial state
            viewOnceSlider.disabled = !viewOnceToggle.checked;
            
            viewOnceToggle.addEventListener('change', () => {
                viewOnceSlider.disabled = !viewOnceToggle.checked;
            });
        }

        // Ephemeral Access — stepper for Max Viewers
        const maxViewersInput = document.getElementById('maxViewersInput');
        const decrBtn         = document.getElementById('maxViewersDecrement');
        const incrBtn         = document.getElementById('maxViewersIncrement');

        if (maxViewersInput && decrBtn && incrBtn) {
            const clamp = v => Math.min(1000, Math.max(1, v || 1));

            decrBtn.addEventListener('click', () => {
                maxViewersInput.value = clamp(parseInt(maxViewersInput.value, 10) - 1);
                this.updateEphemeralSummary();
            });
            incrBtn.addEventListener('click', () => {
                maxViewersInput.value = clamp(parseInt(maxViewersInput.value, 10) + 1);
                this.updateEphemeralSummary();
            });
            maxViewersInput.addEventListener('input', () => this.updateEphemeralSummary());
            maxViewersInput.addEventListener('blur', () => {
                maxViewersInput.value = clamp(parseInt(maxViewersInput.value, 10));
                this.updateEphemeralSummary();
            });
        }

        // Keep the summary pill in sync with any ephemeral control
        ['ephemeralToggle', 'viewOnceToggle', 'viewOnceSecondsSlider'].forEach(id => {
            document.getElementById(id)?.addEventListener('change', () => this.updateEphemeralSummary());
        });
        document.getElementById('viewOnceSecondsSlider')
            ?.addEventListener('input', () => this.updateEphemeralSummary());
            
        // ===== COLLAPSIBLE SECTIONS (Content + Duration) =====
        // Wires the chevron toggles on both the Content and Duration pickers.
        this.setupCollapsibleSections();
    }


    // ========== PHOTO → BASE64 (Realtime DB storage) ==========
    /**
     * Convert a photo URL into a compressed base64 data URL.
     * - If `url` is already a data URI, returns it untouched (idempotent).
     * - Otherwise fetches the remote image, resizes to `maxWidth` and
     *   re-encodes as JPEG (or PNG) to keep DB payloads small.
     */
    async photoUrlToDataUrl(url, maxWidth = 1200, quality = 0.75) {
        if (!url || typeof url !== 'string') return url;
        if (url.startsWith('data:')) return url;

        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            return await this.compressBlobToDataUrl(blob, maxWidth, quality);
        } catch (err) {
            console.error('[Share] Photo conversion failed, trying raw base64:', err);
            try {
                const response = await fetch(url);
                const blob = await response.blob();
                return await this.blobToDataUrl(blob);
            } catch (err2) {
                console.error('[Share] Photo fallback conversion failed:', err2);
                return url; // last resort — keep original URL
            }
        }
    }

    blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    compressBlobToDataUrl(blob, maxWidth, quality) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    try {
                        let w = img.naturalWidth || img.width;
                        let h = img.naturalHeight || img.height;
                        if (!w || !h) return reject(new Error('Invalid image dimensions'));
                        if (w > maxWidth) {
                            h = Math.round(h * maxWidth / w);
                            w = maxWidth;
                        }
                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        canvas.getContext('2d').drawImage(img, 0, 0, w, h);

                        const isPng = blob.type === 'image/png';
                        const mime = isPng ? 'image/png' : 'image/jpeg';
                        resolve(canvas.toDataURL(mime, isPng ? undefined : quality));
                    } catch (e) {
                        reject(e);
                    }
                };
                img.onerror = () => reject(new Error('Image load failed'));
                img.src = reader.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    /**
     * Build the `photos[]` array that will be written to the DB.
     * Every entry carries `url` AND `dataUrl` (both = base64 data URI).
     * URLs that are already base64 are passed through without re-encoding.
     */
    async buildPhotosForStorage(photoIds, onProgress) {
        const photos = [];
        const total = photoIds.length;

        for (let i = 0; i < total; i++) {
            const photo = this.availablePhotos.find(p => p.id === photoIds[i]);
            if (!photo) continue;

            if (onProgress) onProgress(i + 1, total);

            const sourceUrl = photo.dataUrl || photo.url;
            const dataUrl = await this.photoUrlToDataUrl(sourceUrl);

            photos.push({
                id: photo.id,
                name: photo.name,
                url: dataUrl,        // base64 data URI
                dataUrl: dataUrl,    // explicit field
                size: photo.size,
                date: photo.date,
                description: photo.description || '',
                source: photo.source || 'library'   // ← NEW: 'upload' | 'library'
            });
        }
        return photos;
    }

    // Format a Date as the LOCAL "YYYY-MM-DDTHH:mm" string
    // that <input type="datetime-local"> actually expects.
    _toLocalDatetimeString(date) {
        const y  = date.getFullYear();
        const mo = String(date.getMonth() + 1).padStart(2, '0');
        const d  = String(date.getDate()).padStart(2, '0');
        const h  = String(date.getHours()).padStart(2, '0');
        const mi = String(date.getMinutes()).padStart(2, '0');
        return `${y}-${mo}-${d}T${h}:${mi}`;
    }

    // ========== COLLAPSIBLE SECTIONS (Danger Zone pattern) ==========
    setupCollapsibleSections() {
        document.querySelectorAll('.share-section-toggle').forEach(toggle => {
            if (toggle._shareToggleHandler) {
                toggle.removeEventListener('click', toggle._shareToggleHandler);
            }
            toggle._shareToggleHandler = (e) => {
                e.preventDefault();
                this.toggleShareSection(toggle.getAttribute('data-action'));
            };
            toggle.addEventListener('click', toggle._shareToggleHandler);
        });
    }

    toggleShareSection(action) {
        const container = document.getElementById(`${action}Container`);
        const toggle    = document.querySelector(`.share-section-toggle[data-action="${action}"]`);
        if (!container) return;

        const isHidden = (container.style.display === 'none' || !container.style.display);
        container.style.display = isHidden ? 'block' : 'none';

        const chevron = toggle?.querySelector('.action-indicator');
        if (chevron) {
            chevron.style.transition = 'transform 0.2s ease';
            chevron.style.transform  = isHidden ? 'rotate(90deg)' : 'rotate(0deg)';
        }

        if (isHidden) {
            container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    showShareSection(action) {
        const container = document.getElementById(`${action}Container`);
        const toggle    = document.querySelector(`.share-section-toggle[data-action="${action}"]`);
        if (!container) return;
        container.style.display = 'block';
        const chevron = toggle?.querySelector('.action-indicator');
        if (chevron) {
            chevron.style.transition = 'transform 0.2s ease';
            chevron.style.transform  = 'rotate(90deg)';
        }
    }

    hideShareSection(action) {
        const container = document.getElementById(`${action}Container`);
        const toggle    = document.querySelector(`.share-section-toggle[data-action="${action}"]`);
        if (!container) return;
        container.style.display = 'none';
        const chevron = toggle?.querySelector('.action-indicator');
        if (chevron) {
            chevron.style.transition = 'transform 0.2s ease';
            chevron.style.transform  = 'rotate(0deg)';
        }
    }

    isShareSectionOpen(action) {
        const container = document.getElementById(`${action}Container`);
        return !!container && container.style.display !== 'none';
    }


    // ========== LINK LIMIT HELPERS ==========
    /**
     * Ensure there is room to create a new link.
     * If `maxLinks` is already reached, delete exactly ONE destroyed/expired
     * link (preferring destroyed) to free a slot. If none can be freed, throw.
     */
    async ensureSlotAvailable(maxLinks) {
        const currentCount = Object.keys(this.secureLinks).length;
        if (currentCount < maxLinks) return;

        const freed = await this._deleteOneStaleLink();
        if (!freed) {
            throw new Error(
                `You have reached the maximum of ${maxLinks} share links. ` +
                `Please delete an existing link to create a new one.`
            );
        }
    }

    /**
     * Delete exactly ONE destroyed or expired link (never bulk).
     * Returns true if a link was deleted.
     */
    async _deleteOneStaleLink() {
        if (!this.shareDB || !this.userId) return false;

        const now   = new Date();
        const links = Object.values(this.secureLinks);

        // Prefer destroyed links, then expired ones
        const destroyed = links.find(l => l.isDestroyed === true);
        const expired   = links.find(l =>
            !l.isDestroyed &&
            l.expiration &&
            new Date(l.expiration) < now
        );

        const victim = destroyed || expired;
        if (!victim) return false;

        try {
            await this.shareDB.ref(`sharePhotos/${victim.id}`).remove();
            await this.shareDB.ref(`shareLinks/${victim.id}`).remove();
            await this.shareDB.ref(`userLinks/${this.userId}/${victim.id}`).remove();
            delete this.secureLinks[victim.id];
            console.log(
                `[Share] Freed a slot by deleting ` +
                `${victim.isDestroyed ? 'destroyed' : 'expired'} link ${victim.id}`
            );
            return true;
        } catch (err) {
            console.error('[Share] Could not free a slot:', err);
            return false;
        }
    }



        // ========== DURATION PICKER HELPERS ==========
    getDurationTotal() {
        const d = parseInt(document.getElementById('durationDays')?.value,    10) || 0;
        const h = parseInt(document.getElementById('durationHours')?.value,   10) || 0;
        const m = parseInt(document.getElementById('durationMinutes')?.value, 10) || 0;
        const s = parseInt(document.getElementById('durationSeconds')?.value, 10) || 0;
        return d * 86400 + h * 3600 + m * 60 + s;
    }

    setDurationValues({ days = 0, hours = 0, minutes = 0, seconds = 0 } = {}) {
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        set('durationDays',    days);
        set('durationHours',   hours);
        set('durationMinutes', minutes);
        set('durationSeconds', seconds);
        this.updateDurationPreview();
    }

    adjustDuration(unit, delta) {
        const idMap  = { days: 'durationDays', hours: 'durationHours',
                         minutes: 'durationMinutes', seconds: 'durationSeconds' };
        const secMap = { days: 86400, hours: 3600, minutes: 60, seconds: 1 };
        const maxMap = { days: 7,     hours: 23,   minutes: 59, seconds: 59 };

        const el = document.getElementById(idMap[unit]);
        if (!el) return;

        const currentVal = parseInt(el.value, 10) || 0;
        let   newVal     = currentVal + delta;

        newVal = Math.max(0, Math.min(maxMap[unit], newVal));
        if (newVal === currentVal) return;

        // Enforce the 7-day total cap when increasing
        if (delta > 0) {
            const headroom    = 7 * 86400 - this.getDurationTotal();
            const maxIncrease = Math.floor(headroom / secMap[unit]);
            if (maxIncrease < delta) newVal = currentVal + Math.max(0, maxIncrease);
        }

        el.value = newVal;
        this.updateDurationPreview();

        // If a real duration is now set, clear the datetime (mutual exclusivity)
        if (this.getDurationTotal() > 0) {
            const dt = document.getElementById('expirationDate');
            if (dt) dt.value = '';
        }
    }

updateDurationPreview() {
    const expirationEnabled = document.getElementById('expirationToggle')?.checked || false;
    const total             = expirationEnabled ? this.getDurationTotal() : 0;

    const resultBox = document.getElementById('durationResult');
    const resultVal = document.getElementById('durationResultValue');
    const resultDur = document.getElementById('durationResultDuration');

    let when          = null;
    let durationLabel = '';

    if (total > 0) {
        when          = new Date(Date.now() + total * 1000);
        durationLabel = `(${this.formatDurationShort(total)} from now)`;
    } else if (this.editMode && this.currentEditLinkId) {
        const existing = this.secureLinks[this.currentEditLinkId];
        if (existing?.expiration) {
            when          = new Date(existing.expiration);
            durationLabel = '(unchanged)';
        }
    }

    if (!when) {
        // Both toggle states fall back to the same 7-day default
        when          = new Date(Date.now() + 7 * 86400 * 1000);
        durationLabel = '(7 days default)';
    }

    if (resultBox) resultBox.style.display = 'flex';
    if (resultVal) resultVal.textContent   = this.formatExpiryLabel(when);
    if (resultDur) resultDur.textContent   = durationLabel;
}

    formatDurationShort(total) {
        const d = Math.floor(total / 86400);
        const h = Math.floor((total % 86400) / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const parts = [];
        if (d) parts.push(`${d}d`);
        if (h) parts.push(`${h}h`);
        if (m) parts.push(`${m}m`);
        if (s) parts.push(`${s}s`);
        return parts.join(' ') || '0s';
    }

    formatExpiryLabel(date) {
        const now      = new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        if (date.toDateString() === now.toDateString())      return `Today at ${timeStr}`;
        if (date.toDateString() === tomorrow.toDateString()) return `Tomorrow at ${timeStr}`;

        const dayStr = date.toLocaleDateString([], {
            month: 'short', day: 'numeric', year: 'numeric'
        });
        return `${dayStr} at ${timeStr}`;
    }


updateEphemeralSummary() {
    const summaryEl = document.getElementById('ephemeralSummaryText');
    if (!summaryEl) return;

    // Toggle OFF → show the default helper text
    const ephemeralToggle = document.getElementById('ephemeralToggle');
    if (!ephemeralToggle || !ephemeralToggle.checked) {
        summaryEl.textContent = 'Limit who can open the link and how briefly';
        return;
    }

    const maxViewers = parseInt(document.getElementById('maxViewersInput')?.value, 10) || 1;
    const viewOnce   = document.getElementById('viewOnceToggle')?.checked || false;
    const seconds    = parseInt(document.getElementById('viewOnceSecondsSlider')?.value, 10) || 3;

    const peopleText = maxViewers === 1 ? '1 person' : `${maxViewers} people`;
    const viewText   = viewOnce
        ? `each views once for ${seconds}s`
        : 'unlimited views';

    summaryEl.textContent = `${peopleText} · ${viewText}`;
}
}

// ========== BOOTSTRAP ==========
const shareModule = new ShareModule();
window.shareModule = shareModule;

window.addEventListener('authSuccess', () => shareModule.initShareModule());
window.addEventListener('authReady',   () => shareModule.initShareModule());