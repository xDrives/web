// ============================================================
// credential-manager.js
// Line-by-line fields with blocks, comments, hashtags, URLs
// ============================================================

class CredentialManager {
    constructor() {
        // ---------- CORE ----------
        this.lines = [];               // array of line objects
        this.showPasswords = false;
        this.isUpdating = false;
        this.syncInProgress = false;
        this.isInitialized = false;
        this.pendingOperations = new Map();
        this.firebaseListeners = {};

        // ---------- INDEXEDDB ----------
        this.dbName = 'CredentialDatabase';
        this.dbVersion = 4;            // increment
        this.db = null;

        // ---------- UI STATE ----------
        this.currentPreviewFilter = 'all';
        this.currentSearchTerm = '';
        this.debounceTimer = null;
        this.searchDebounceTimer = null;
        this.syncTimer = null;

        // ---------- ICON/SERVICE MAP (SORTED A-Z) ----------
        this.SERVICE_BRANDS = {
            adobe: { icon: 'fab fa-adobe', brand: 'Adobe' },
            amazon: { icon: 'fab fa-amazon', brand: 'Amazon' },
            apple: { icon: 'fab fa-apple', brand: 'Apple' },
            aws: { icon: 'fab fa-aws', brand: 'AWS' },
            azure: { icon: 'fab fa-microsoft', brand: 'Azure' },
            behance: { icon: 'fab fa-behance', brand: 'Behance' },
            bitbucket: { icon: 'fab fa-bitbucket', brand: 'Bitbucket' },
            blogger: { icon: 'fab fa-blogger-b', brand: 'Blogger' },
            bluesky: { icon: 'fas fa-cloud-sun', brand: 'Bluesky' },
            buymeacoffee: { icon: 'fas fa-mug-hot', brand: 'Buy Me a Coffee' },
            cloudflare: { icon: 'fas fa-cloud', brand: 'Cloudflare' },
            dailymotion: { icon: 'fas fa-play-circle', brand: 'Dailymotion' },
            devto: { icon: 'fab fa-dev', brand: 'Dev.to' },
            digitalocean: { icon: 'fas fa-cloud', brand: 'DigitalOcean' },
            discord: { icon: 'fab fa-discord', brand: 'Discord' },
            dribbble: { icon: 'fab fa-dribbble', brand: 'Dribbble' },
            dropbox: { icon: 'fab fa-dropbox', brand: 'Dropbox' },
            ds: { icon: 'fab fa-discord', brand: 'Discord' },
            etsy: { icon: 'fab fa-etsy', brand: 'Etsy' },
            fb: { icon: 'fab fa-facebook', brand: 'Facebook' },
            facebook: { icon: 'fab fa-facebook', brand: 'Facebook' },
            figma: { icon: 'fab fa-figma', brand: 'Figma' },
            fl: { icon: 'fab fa-flickr', brand: 'Flickr' },
            flickr: { icon: 'fab fa-flickr', brand: 'Flickr' },
            gcp: { icon: 'fab fa-google', brand: 'Google Cloud' },
            gh: { icon: 'fab fa-github', brand: 'GitHub' },
            gitlab: { icon: 'fab fa-gitlab', brand: 'GitLab' },
            gmail: { icon: 'fas fa-envelope', brand: 'Gmail' },
            google: { icon: 'fab fa-google', brand: 'Google' },
            gotomeeting: { icon: 'fas fa-video', brand: 'GoToMeeting' },
            hashnode: { icon: 'fas fa-hashtag', brand: 'Hashnode' },
            icloud: { icon: 'fas fa-cloud', brand: 'iCloud' },
            ig: { icon: 'fab fa-instagram', brand: 'Instagram' },
            instagram: { icon: 'fab fa-instagram', brand: 'Instagram' },
            jitsi: { icon: 'fas fa-video', brand: 'Jitsi' },
            kick: { icon: 'fas fa-bolt', brand: 'Kick' },
            kofi: { icon: 'fas fa-mug-saucer', brand: 'Ko-fi' },
            li: { icon: 'fab fa-linkedin-in', brand: 'LinkedIn' },
            line: { icon: 'fab fa-line', brand: 'Line' },
            linkedin: { icon: 'fab fa-linkedin-in', brand: 'LinkedIn' },
            mastodon: { icon: 'fab fa-mastodon', brand: 'Mastodon' },
            medium: { icon: 'fab fa-medium-m', brand: 'Medium' },
            meet: { icon: 'fas fa-comment-dots', brand: 'Google Meet' },
            microsoft: { icon: 'fab fa-microsoft', brand: 'Microsoft' },
            mixer: { icon: 'fas fa-gamepad', brand: 'Mixer' },
            netflix: { icon: 'fab fa-netflix', brand: 'Netflix' },
            notion: { icon: 'fas fa-book', brand: 'Notion' },
            odysee: { icon: 'fas fa-eye', brand: 'Odysee' },
            onedrive: { icon: 'fab fa-microsoft', brand: 'OneDrive' },
            onlyfans: { icon: 'fas fa-dollar-sign', brand: 'OnlyFans' },
            outlook: { icon: 'fas fa-envelope', brand: 'Outlook' },
            patreon: { icon: 'fab fa-patreon', brand: 'Patreon' },
            paypal: { icon: 'fab fa-paypal', brand: 'PayPal' },
            periscope: { icon: 'fas fa-broadcast-tower', brand: 'Periscope' },
            pin: { icon: 'fab fa-pinterest-p', brand: 'Pinterest' },
            pinterest: { icon: 'fab fa-pinterest-p', brand: 'Pinterest' },
            producthunt: { icon: 'fab fa-product-hunt', brand: 'Product Hunt' },
            protonmail: { icon: 'fas fa-envelope', brand: 'ProtonMail' },
            rd: { icon: 'fab fa-reddit-alien', brand: 'Reddit' },
            reddit: { icon: 'fab fa-reddit-alien', brand: 'Reddit' },
            rumble: { icon: 'fas fa-video', brand: 'Rumble' },
            sc: { icon: 'fab fa-snapchat-ghost', brand: 'Snapchat' },
            shopify: { icon: 'fab fa-shopify', brand: 'Shopify' },
            signal: { icon: 'fas fa-comment-dots', brand: 'Signal' },
            skype: { icon: 'fab fa-skype', brand: 'Skype' },
            slack: { icon: 'fab fa-slack', brand: 'Slack' },
            snapchat: { icon: 'fab fa-snapchat-ghost', brand: 'Snapchat' },
            soundcloud: { icon: 'fab fa-soundcloud', brand: 'SoundCloud' },
            spotify: { icon: 'fab fa-spotify', brand: 'Spotify' },
            stripe: { icon: 'fab fa-stripe', brand: 'Stripe' },
            substack: { icon: 'fas fa-newspaper', brand: 'Substack' },
            tb: { icon: 'fab fa-tumblr', brand: 'Tumblr' },
            teams: { icon: 'fas fa-users', brand: 'Teams' },
            telegram: { icon: 'fab fa-telegram-plane', brand: 'Telegram' },
            threads: { icon: 'fab fa-threads', brand: 'Threads' },
            tiktok: { icon: 'fab fa-tiktok', brand: 'TikTok' },
            tumblr: { icon: 'fab fa-tumblr', brand: 'Tumblr' },
            tw: { icon: 'fab fa-x-twitter', brand: 'Twitter' },
            twitch: { icon: 'fab fa-twitch', brand: 'Twitch' },
            twitter: { icon: 'fab fa-x-twitter', brand: 'Twitter' },
            vimeo: { icon: 'fab fa-vimeo-v', brand: 'Vimeo' },
            vk: { icon: 'fab fa-vk', brand: 'VK' },
            vsco: { icon: 'fas fa-camera', brand: 'VSCO' },
            wa: { icon: 'fab fa-whatsapp', brand: 'WhatsApp' },
            webex: { icon: 'fas fa-video', brand: 'Webex' },
            wechat: { icon: 'fab fa-weixin', brand: 'WeChat' },
            whereby: { icon: 'fas fa-video', brand: 'Whereby' },
            wordpress: { icon: 'fab fa-wordpress', brand: 'WordPress' },
            x: { icon: 'fab fa-x-twitter', brand: 'X' },
            yahoo: { icon: 'fab fa-yahoo', brand: 'Yahoo' },
            yt: { icon: 'fab fa-youtube', brand: 'YouTube' },
            youtube: { icon: 'fab fa-youtube', brand: 'YouTube' },
            zoom: { icon: 'fas fa-video', brand: 'Zoom' }
        };

        this.FIELD_KEYWORDS = { 
            password: { icon: 'fas fa-key', sensitive: true },
            pass: { icon: 'fas fa-key', sensitive: true },
            pwd: { icon: 'fas fa-key', sensitive: true },
            username: { icon: 'fas fa-user', sensitive: false },
            user: { icon: 'fas fa-user', sensitive: false },
            email: { icon: 'fas fa-envelope', sensitive: false },
            mail: { icon: 'fas fa-envelope', sensitive: false },
            link: { icon: 'fas fa-link', sensitive: false },
            url: { icon: 'fas fa-link', sensitive: false },
            website: { icon: 'fas fa-globe', sensitive: false },
            domain: { icon: 'fas fa-globe', sensitive: false },
            ip: { icon: 'fas fa-network-wired', sensitive: false },
            port: { icon: 'fas fa-plug', sensitive: false },
            api: { icon: 'fas fa-code', sensitive: true },
            token: { icon: 'fas fa-ticket-alt', sensitive: true },
            secret: { icon: 'fas fa-shield-alt', sensitive: true },
            key: { icon: 'fas fa-key', sensitive: true },
            note: { icon: 'fas fa-pencil-alt', sensitive: false },
            comment: { icon: 'fas fa-comment', sensitive: false },
            phone: { icon: 'fas fa-phone', sensitive: false },
            mobile: { icon: 'fas fa-mobile-alt', sensitive: false },
            address: { icon: 'fas fa-home', sensitive: false },
            city: { icon: 'fas fa-city', sensitive: false },
            state: { icon: 'fas fa-flag', sensitive: false },
            zip: { icon: 'fas fa-mail-bulk', sensitive: false },
            postal: { icon: 'fas fa-mail-bulk', sensitive: false },
            country: { icon: 'fas fa-flag', sensitive: false },
            dob: { icon: 'fas fa-calendar-day', sensitive: false },
            birthday: { icon: 'fas fa-cake-candles', sensitive: false },
            ssn: { icon: 'fas fa-id-card', sensitive: true },
            tax: { icon: 'fas fa-file-invoice', sensitive: true },
            id: { icon: 'fas fa-id-card', sensitive: false },
            license: { icon: 'fas fa-id-card', sensitive: false },
            passport: { icon: 'fas fa-passport', sensitive: true },
            bank: { icon: 'fas fa-university', sensitive: true },
            account: { icon: 'fas fa-user-circle', sensitive: false },
            routing: { icon: 'fas fa-route', sensitive: true },
            swift: { icon: 'fas fa-globe', sensitive: true },
            iban: { icon: 'fas fa-credit-card', sensitive: true },
            crypto: { icon: 'fab fa-bitcoin', sensitive: true },
            wallet: { icon: 'fas fa-wallet', sensitive: true },
            seed: { icon: 'fas fa-seedling', sensitive: true },
            mnemonic: { icon: 'fas fa-list', sensitive: true },
            recovery: { icon: 'fas fa-undo-alt', sensitive: true },
            backup: { icon: 'fas fa-hdd', sensitive: true },
            security: { icon: 'fas fa-shield-alt', sensitive: false },
            question: { icon: 'fas fa-question-circle', sensitive: false },
            answer: { icon: 'fas fa-reply', sensitive: false },
            pin: { icon: 'fas fa-lock', sensitive: true },
            code: { icon: 'fas fa-qrcode', sensitive: true },
            otp: { icon: 'fas fa-clock', sensitive: true },
            '2fa': { icon: 'fas fa-shield-alt', sensitive: true },
            mfa: { icon: 'fas fa-shield-alt', sensitive: true },
            recoverycode: { icon: 'fas fa-undo-alt', sensitive: true },
            backupcode: { icon: 'fas fa-hdd', sensitive: true },
            server: { icon: 'fas fa-server', sensitive: false },
            host: { icon: 'fas fa-server', sensitive: false },
            database: { icon: 'fas fa-database', sensitive: false },
            db: { icon: 'fas fa-database', sensitive: false },
            table: { icon: 'fas fa-table', sensitive: false },
            bucket: { icon: 'fas fa-bucket', sensitive: false },
            region: { icon: 'fas fa-globe-americas', sensitive: false },
            zone: { icon: 'fas fa-globe', sensitive: false },
            oauth: { icon: 'fas fa-shield-alt', sensitive: true },
            clientid: { icon: 'fas fa-id-card', sensitive: false },
            clientsecret: { icon: 'fas fa-key', sensitive: true },
            webhook: { icon: 'fas fa-link', sensitive: false },
            endpoint: { icon: 'fas fa-link', sensitive: false },
            name: { icon: 'fas fa-user', sensitive: false },
         };

        // ---------- INIT ----------
        this.init();
    }

    // ============================================================
    //  INITIALIZATION & INDEXEDDB
    // ============================================================

    async init() {
        console.log('Credential Manager (line-by-line with blocks & comments) initializing');
        await this.initIndexedDB();
        await this.loadFromIndexedDB();

        if (document.getElementById('credentialContainer')) {
            this.render('credentialContainer');
        }

        await this.initFirebaseSync();
        this.isInitialized = true;
    }

    async initIndexedDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            request.onerror = (e) => reject(e.target.error);
            request.onsuccess = (e) => {
                this.db = e.target.result;
                resolve();
            };
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('lines')) {
                    const store = db.createObjectStore('lines', { keyPath: 'id' });
                    store.createIndex('lastUpdated', 'lastUpdated');
                    store.createIndex('syncVersion', 'syncVersion');
                }
                if (!db.objectStoreNames.contains('syncMetadata')) {
                    db.createObjectStore('syncMetadata', { keyPath: 'key' });
                }
            };
        });
    }

    async loadFromIndexedDB() {
        try {
            const data = await this.getFromIndexedDB('lines', 'main_lines');
            if (data && data.lines && data.lines.length > 0) {
                this.lines = data.lines;
                this.showPasswords = data.showPasswords || false;
                this.updateTextareaFromLines();
                this.updatePreview();
                this.updateFilterCount();
            } else {
                this.initializeEmptyData();
            }
        } catch (e) {
            console.error('Error loading from IndexedDB:', e);
            this.initializeEmptyData();
        }
    }

    async saveToIndexedDB(data) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject('DB not initialized');
            const tx = this.db.transaction(['lines'], 'readwrite');
            const store = tx.objectStore('lines');
            const record = {
                id: 'main_lines',
                lines: data.lines,
                showPasswords: data.showPasswords,
                lastUpdated: data.lastUpdated || new Date().toISOString(),
                syncVersion: data.syncVersion || Date.now()
            };
            store.put(record);
            tx.oncomplete = resolve;
            tx.onerror = (e) => reject(e.target.error);
        });
    }

    getFromIndexedDB(store, id) {
        return new Promise((resolve, reject) => {
            if (!this.db) return resolve(null);
            const tx = this.db.transaction([store], 'readonly');
            const req = tx.objectStore(store).get(id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = (e) => reject(e.target.error);
        });
    }

    async saveSyncMetadataToIndexedDB(key, value) {
        if (!this.db) return;
        const tx = this.db.transaction(['syncMetadata'], 'readwrite');
        tx.objectStore('syncMetadata').put({ key, value, timestamp: Date.now() });
        await new Promise(r => tx.oncomplete = r);
    }

    async getSyncMetadataFromIndexedDB(key) {
        if (!this.db) return null;
        const tx = this.db.transaction(['syncMetadata'], 'readonly');
        const req = tx.objectStore('syncMetadata').get(key);
        const result = await new Promise(r => req.onsuccess = () => r(req.result));
        return result ? result.value : null;
    }

    // ============================================================
    //  DATA MODEL (lines ↔ textarea)
    // ============================================================

    initializeEmptyData() {
        this.lines = [];
        this.saveToStorage();
    }

    // Parse textarea content into lines array
    parseTextToLines(text) {
        const rawLines = text.split('\n');
        const result = [];
        let inBlock = false;
        let blockId = null;
        let inMultilineComment = false;
        let currentCommentText = '';
        let idCounter = 0;

        for (let raw of rawLines) {
            const trimmed = raw.trim();
            const isBlockStart = trimmed === '{';
            const isBlockEnd = trimmed === '}';

            // Handle multiline comments /* ... */
            if (inMultilineComment) {
                currentCommentText += raw + '\n';
                if (trimmed.endsWith('*/')) {
                    inMultilineComment = false;
                    // Push as a single comment line
                    const commentText = currentCommentText.trim();
                    result.push({
                        id: 'line_' + (idCounter++),
                        type: 'comment',
                        label: 'Comment',
                        value: commentText,
                        icon: 'fas fa-comment-slash',
                        isSecret: false,
                        pending: false,
                        pendingAt: null,
                        blockId: null,
                        raw: commentText,
                        isEmpty: false
                    });
                    currentCommentText = '';
                }
                continue;
            }

            if (trimmed.startsWith('/*')) {
                if (trimmed.endsWith('*/')) {
                    // Single line comment
                    const commentText = trimmed.substring(2, trimmed.length - 2).trim();
                    result.push({
                        id: 'line_' + (idCounter++),
                        type: 'comment',
                        label: 'Comment',
                        value: commentText,
                        icon: 'fas fa-comment-slash',
                        isSecret: false,
                        pending: false,
                        pendingAt: null,
                        blockId: null,
                        raw: commentText,
                        isEmpty: false
                    });
                } else {
                    inMultilineComment = true;
                    currentCommentText = raw;
                }
                continue;
            }

            // Line comment //
            if (trimmed.startsWith('//')) {
                const commentText = trimmed.substring(2).trim();
                result.push({
                    id: 'line_' + (idCounter++),
                    type: 'comment',
                    label: 'Comment',
                    value: commentText,
                    icon: 'fas fa-comment-slash',
                    isSecret: false,
                    pending: false,
                    pendingAt: null,
                    blockId: null,
                    raw: commentText,
                    isEmpty: false
                });
                continue;
            }

            // Block start/end
            if (isBlockStart) {
                inBlock = true;
                blockId = 'block_' + (idCounter++);
                // We don't push a line for '{' itself; we use it as grouping marker.
                // We'll store blockId on subsequent fields.
                continue;
            }

            if (isBlockEnd) {
                inBlock = false;
                blockId = null;
                continue;
            }

            // Empty line
            if (trimmed === '') {
                result.push({
                    id: 'line_' + (idCounter++),
                    type: 'empty',
                    label: '',
                    value: '',
                    icon: 'fas fa-minus',
                    isSecret: false,
                    pending: false,
                    pendingAt: null,
                    blockId: inBlock ? blockId : null,
                    raw: '',
                    isEmpty: true
                });
                continue;
            }

            // Regular line: parse label:value or plain value, handle #hashtag
            let label = '';
            let value = trimmed;

            // Check for #hashtag at start
            const hashtagMatch = trimmed.match(/^#([a-zA-Z0-9_]+)(?::\s*(.*))?$/);
            if (hashtagMatch) {
                const platform = hashtagMatch[1].toLowerCase();
                const val = (hashtagMatch[2] || '').trim();
                if (this.SERVICE_BRANDS[platform]) {
                    label = platform;
                    value = val || platform; // if no value, use platform name
                } else {
                    // Not a known platform, treat as plain text with # prefix
                    label = 'Hashtag';
                    value = trimmed;
                }
            } else {
                // Check for colon
                const colonIndex = trimmed.indexOf(':');
                if (colonIndex !== -1) {
                    const key = trimmed.substring(0, colonIndex).trim();
                    const val = trimmed.substring(colonIndex + 1).trim();
                    // Check if key is a known credential keyword
                    if (this.FIELD_KEYWORDS[key.toLowerCase()]) {
                        label = key;
                        value = val;
                    } else {
                        // Unknown key, treat as label
                        label = key;
                        value = val;
                    }
                } else {
                    // No colon: whole line is a value with label 'Text'
                    label = 'Text';
                    value = trimmed;
                }
            }

            // Determine icon
            let icon = this.getFieldIcon(label, value);

            // Detect if this is a secret field
            const isSecret = this.isSecretField(label);

            result.push({
                id: 'line_' + (idCounter++),
                type: 'field',
                label: label,
                value: value,
                icon: icon,
                isSecret: isSecret,
                pending: false,
                pendingAt: null,
                blockId: inBlock ? blockId : null,
                raw: trimmed,
                isEmpty: false
            });
        }

        // If there was an unclosed multiline comment, push whatever we have
        if (inMultilineComment) {
            result.push({
                id: 'line_' + (idCounter++),
                type: 'comment',
                label: 'Comment',
                value: currentCommentText.trim(),
                icon: 'fas fa-comment-slash',
                isSecret: false,
                pending: false,
                pendingAt: null,
                blockId: null,
                raw: currentCommentText.trim(),
                isEmpty: false
            });
        }

        return result;
    }

    // Convert lines back to textarea text
    linesToText(lines) {
        let text = '';
        let blockId = null;
        let inBlock = false;

        for (const line of lines) {
            // Check if we need to start a block
            if (line.blockId && !inBlock) {
                text += '{\n';
                inBlock = true;
                blockId = line.blockId;
            }

            // If we have a block change, close previous and open new
            if (inBlock && line.blockId !== blockId) {
                text += '}\n';
                inBlock = false;
                blockId = null;
                // Then if this line has a blockId, open new
                if (line.blockId) {
                    text += '{\n';
                    inBlock = true;
                    blockId = line.blockId;
                }
            }

            if (line.type === 'comment') {
                // For simplicity, we output as // comment
                text += `// ${line.value}\n`;
            } else if (line.type === 'empty') {
                text += '\n';
            } else if (line.type === 'field') {
                if (line.label && line.label.toLowerCase() !== 'text') {
                    text += `${line.label}: ${line.value}\n`;
                } else {
                    text += `${line.value}\n`;
                }
            }
        }

        if (inBlock) {
            text += '}\n';
        }

        return text;
    }

    updateTextareaFromLines() {
        const text = this.linesToText(this.lines);
        const textarea = document.getElementById('credentialTextarea');
        if (textarea) textarea.value = text;
    }

    isSecretField(label) {
        const lower = label.toLowerCase();
        return this.FIELD_KEYWORDS[lower]?.sensitive || false;
    }

    // ============================================================
    //  FIREBASE SYNC (adapted to lines)
    // ============================================================

    async initFirebaseSync() {
        if (!window.authModule || !window.authModule.isLoggedIn()) {
            console.log('Firebase sync not available - user not authenticated');
            return;
        }
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser?.phone);
            if (!encodedPhone) return;
            console.log('Setting up Firebase real-time listeners...');
            const credRef = homeDb.db.ref(`userData/${encodedPhone}/lineData`);
            this.setupFirebaseListener('lines', credRef);
            await this.loadFromFirebase();
        } catch (e) {
            console.error('Error initializing Firebase sync:', e);
        }
    }

    setupFirebaseListener(type, ref) {
        if (this.firebaseListeners[type]) {
            if (this.firebaseListeners[type].value) {
                ref.off('value', this.firebaseListeners[type].value);
            }
        }
        const listener = (snapshot) => {
            const data = snapshot.val();
            if (data && this.pendingOperations.size === 0) {
                this.handleFirebaseUpdate(data);
            }
        };
        ref.on('value', listener);
        this.firebaseListeners[type] = { value: listener };
    }

    async loadFromFirebase() {
        if (!window.authModule || !window.authModule.isLoggedIn()) return false;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return false;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser?.phone);
            if (!encodedPhone) return false;
            const ref = homeDb.db.ref(`userData/${encodedPhone}/lineData`);
            const snapshot = await ref.once('value');
            const firebaseData = snapshot.val();
            if (firebaseData && Object.keys(firebaseData).length > 0) {
                const metadata = firebaseData._metadata || {};
                delete firebaseData._metadata;
                const lines = Object.keys(firebaseData)
                    .filter(key => key.startsWith('line_'))
                    .map(key => firebaseData[key])
                    .sort((a, b) => a.id.localeCompare(b.id));
                if (lines.length > 0 && this.hasLineDataChanged(lines, this.lines)) {
                    console.log('Firebase lines differ from cache, updating...');
                    this.lines = lines;
                    this.showPasswords = false;
                    await this.saveToIndexedDB({
                        lines: this.lines,
                        showPasswords: this.showPasswords,
                        lastUpdated: metadata.lastSync,
                        syncVersion: metadata.version
                    });
                    this.updateTextareaFromLines();
                    this.updatePreview();
                    this.updateFilterCount();
                }
                return true;
            } else {
                console.log('No line data in Firebase, uploading local cache...');
                await this.saveAllLinesToFirebase();
                return false;
            }
        } catch (e) {
            console.error('Error loading from Firebase:', e);
            return false;
        }
    }

    hasLineDataChanged(firebaseLines, localLines) {
        if (firebaseLines.length !== localLines.length) return true;
        for (let i = 0; i < firebaseLines.length; i++) {
            const f = firebaseLines[i];
            const l = localLines[i];
            if (f.type !== l.type || f.label !== l.label || f.value !== l.value ||
                f.blockId !== l.blockId || f.pending !== l.pending) return true;
        }
        return false;
    }

    async handleFirebaseUpdate(data) {
        if (this.pendingOperations.size > 0) return;
        console.log('Firebase line data updated');
        if (data && typeof data === 'object') {
            const metadata = data._metadata;
            delete data._metadata;
            const lines = Object.keys(data)
                .filter(key => key.startsWith('line_'))
                .map(key => data[key])
                .sort((a, b) => a.id.localeCompare(b.id));
            if (lines.length > 0 && this.hasLineDataChanged(lines, this.lines)) {
                this.lines = lines;
                await this.saveToIndexedDB({
                    lines: this.lines,
                    showPasswords: this.showPasswords,
                    lastUpdated: metadata?.lastSync,
                    syncVersion: metadata?.version
                });
                this.updateTextareaFromLines();
                this.updatePreview();
                this.updateFilterCount();
            }
        }
    }

    async saveToFirebase() {
        if (!window.authModule || !window.authModule.isLoggedIn()) return false;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return false;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser?.phone);
            if (!encodedPhone) return false;
            this.pendingOperations.set('line_sync', true);
            const updates = {};
            for (const line of this.lines) {
                updates[`userData/${encodedPhone}/lineData/${line.id}`] = line;
            }
            updates[`userData/${encodedPhone}/lineData/_metadata`] = {
                totalLines: this.lines.length,
                lastSync: new Date().toISOString(),
                version: Date.now()
            };
            const ref = homeDb.db.ref();
            await ref.update(updates);
            setTimeout(() => this.pendingOperations.delete('line_sync'), 500);
            return true;
        } catch (e) {
            console.error('Error saving to Firebase:', e);
            this.showNotification('Error saving to cloud', 'error');
            return false;
        }
    }

    async saveSingleLineToFirebase(lineId) {
        if (!window.authModule || !window.authModule.isLoggedIn()) return false;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return false;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser?.phone);
            if (!encodedPhone) return false;
            const line = this.lines.find(l => l.id === lineId);
            if (!line) return false;
            this.pendingOperations.set(`line_sync_${lineId}`, true);
            const ref = homeDb.db.ref(`userData/${encodedPhone}/lineData/${lineId}`);
            await ref.set(line);
            setTimeout(() => this.pendingOperations.delete(`line_sync_${lineId}`), 500);
            return true;
        } catch (e) {
            console.error('Error saving line:', e);
            return false;
        }
    }

    async saveAllLinesToFirebase() {
        return this.saveToFirebase();
    }

    // ============================================================
    //  PERSISTENCE
    // ============================================================

    async saveToStorage() {
        if (this.isUpdating) return;
        this.isUpdating = true;
        try {
            await this.saveToIndexedDB({
                lines: this.lines,
                showPasswords: this.showPasswords,
                lastUpdated: new Date().toISOString(),
                syncVersion: Date.now()
            });
            console.log('Line data saved to IndexedDB');
            setTimeout(() => this.saveToFirebase(), 100);
        } catch (e) {
            console.error('Error saving to storage:', e);
        } finally {
            this.isUpdating = false;
        }
    }

    // ============================================================
    //  UI RENDERING (textarea + preview list)
    // ============================================================

    render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) {
            console.error('Container not found:', containerId);
            return;
        }
        container.innerHTML = this.getUIHTML();
        this.attachUIEvents();
        this.updateTextareaFromLines();
        this.updatePreview();
        this.updateFilterCount();
    }

    getUIHTML() {
        return `
            <div class="credential-modern-ui" style="padding: 0; margin: 0;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <i class="fas fa-key" style="color: var(--primary); font-size: 1.2rem;"></i>
                        <span style="font-weight: 600; font-size: 1rem;">Credential Manager</span>
                        <span style="font-size: 0.7rem; background: var(--bg-secondary); padding: 2px 10px; border-radius: 12px; color: var(--text-secondary);">blocks + comments</span>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <button id="cmToggleTheme" class="btn btn-secondary" style="padding: 4px 10px; font-size: 0.8rem;">
                            <i class="fas fa-moon"></i>
                        </button>
                        <button id="cmClearAll" class="btn btn-danger" style="padding: 4px 10px; font-size: 0.8rem;">
                            <i class="fas fa-trash"></i> Clear
                        </button>
                        <button id="cmCopyAll" class="btn btn-primary" style="padding: 4px 10px; font-size: 0.8rem;">
                            <i class="fas fa-copy"></i> Copy
                        </button>
                    </div>
                </div>

                <!-- Flex container with fixed height – draggable divider controls the input height -->
                <div class="main-grid" style="display: flex; flex-direction: column; height: 600px; gap: 0; border-radius: 12px; overflow: hidden; border: 1px solid var(--border-color);">

                    <!-- TOP: Textarea Input -->
                    <section id="credentialInputPanel" class="panel" style="
                        height: 300px;
                        flex-shrink: 0;
                        background: var(--bg-card);
                        display: flex;
                        flex-direction: column;
                        overflow: hidden;
                    ">
                        <div class="panel-header" style="
                            padding: 10px 16px;
                            border-bottom: 1px solid var(--border-color);
                            background: var(--bg-secondary);
                            display: flex;
                            justify-content: space-between;
                            font-size: 0.85rem;
                            font-weight: 600;
                            color: var(--text-secondary);
                            flex-shrink: 0;
                        ">
                            <span><i class="fas fa-pen"></i> Input</span>
                            <span><i class="fas fa-info-circle"></i> { ... } blocks, // comments</span>
                        </div>
                        <div class="panel-body" style="
                            padding: 12px;
                            flex: 1;
                            display: flex;
                            flex-direction: column;
                            min-height: 0;
                        ">
                            <textarea id="credentialTextarea" class="smart-textarea" style="
                                width:100%;
                                height:100%;
                                resize: none;
                                background: var(--bg-input);
                                border: none;
                                outline: none;
                                font-family: 'Courier New', monospace;
                                font-size: 14px;
                                line-height: 1.7;
                                color: var(--text-primary);
                                padding: 8px;
                                box-sizing: border-box;
                            " placeholder="Type each field on a new line.&#10;&#10;Examples:&#10;user: alice123&#10;password: SuperSecret&#10;#tiktok: @alice&#10;https://example.com&#10;{&#10;  user: bob&#10;  pass: secure&#10;}&#10;// This is a comment" spellcheck="false"></textarea>
                        </div>
                    </section>

                    <!-- DIVIDER (draggable) -->
                    <div id="cmDivider" style="
                        height: 8px;
                        background: var(--border);
                        cursor: ns-resize;
                        flex-shrink: 0;
                        transition: background 0.2s;
                        border-radius: 4px;
                        margin: 0 4px;
                    ">
                    </div>

                    <!-- BOTTOM: Live Preview -->
                    <section class="panel" style="
                        flex: 1;
                        min-height: 0;
                        background: var(--bg-card);
                        display: flex;
                        flex-direction: column;
                        overflow: hidden;
                    ">
                        <div class="panel-header" style="
                            padding: 10px 16px;
                            border-bottom: 1px solid var(--border-color);
                            background: var(--bg-secondary);
                            display: flex;
                            justify-content: space-between;
                            font-size: 0.85rem;
                            font-weight: 600;
                            color: var(--text-secondary);
                            flex-shrink: 0;
                        ">
                            <span><i class="fas fa-eye"></i> Live Preview</span>
                            <span><i class="fas fa-copy"></i> <span id="previewCount">0</span> lines</span>
                        </div>
                        <div class="panel-body" id="previewBody" style="
                            padding: 12px;
                            flex: 1;
                            overflow-y: auto;
                            min-height: 0;
                        ">
                            ${this.getPreviewSectionHTML()}
                        </div>
                    </section>
                </div>
            </div>
        `;
    }

    getPreviewSectionHTML() {
        return `
            <div class="preview-section" style="margin-top: 0;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <h3 style="margin: 0; color: var(--text); display: flex; align-items: center; gap: 8px; font-size: 0.96rem;">
                            <i class="fas fa-display" style="color: var(--active); font-size: 0.8rem;"></i>
                            Fields
                        </h3>
                        <button id="togglePasswordVisibility" style="
                            background: transparent;
                            border: 1px solid var(--active);
                            color: var(--active);
                            padding: 4px 6px;
                            border-radius: 4px;
                            cursor: pointer;
                            font-size: 0.65rem;
                            display: flex;
                            align-items: center;
                            gap: 4px;
                            transition: all 0.2s;
                        " onmouseover="this.style.backgroundColor='rgba(56,189,248,0.1)'"
                        onmouseout="this.style.backgroundColor='transparent'">
                            <i class="fas fa-eye" style="font-size: 0.65rem;"></i> Show Passwords
                        </button>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <span style="font-size: 0.65rem; color: var(--muted); display: flex; align-items: center; gap: 4px;">
                            <i class="fas fa-circle" style="color: var(--primary); font-size: 0.48rem;"></i> Active
                        </span>
                        <span style="font-size: 0.65rem; color: var(--muted); display: flex; align-items: center; gap: 4px;">
                            <i class="fas fa-circle" style="color: var(--danger); font-size: 0.48rem;"></i> Pending
                        </span>
                    </div>
                </div>

                <!-- Search and Filter -->
                <div class="preview-actions" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 12px;">
                    <div class="preview-search" style="flex: 1; min-width: 200px; position: relative; background: var(--card-bg); border: 1px solid var(--border); border-radius: 8px; padding: 4px 8px; display: flex; align-items: center; transition: all 0.3s;">
                        <i class="fas fa-search" style="color: var(--text-secondary); font-size: 0.85rem; margin-right: 8px;"></i>
                        <input type="text" id="previewSearchInput" placeholder="Search fields..." style="flex:1; background:transparent; border:none; color:var(--text-primary); font-size:0.8rem; padding:4px 0; outline:none;" oninput="credentialManager.handlePreviewSearch()">
                        <div id="searchResultsCount" style="display:none; align-items:center; gap:6px; margin-left:8px; padding-left:8px; border-left:1px solid var(--border); color:var(--text-secondary); font-size:0.65rem; font-weight:500; white-space:nowrap;">
                            <span id="searchResultCountValue">0</span>
                            <span>results</span>
                            <button id="clearSearchBtn" style="background:transparent; border:none; color:var(--danger); cursor:pointer; padding:2px 4px; font-size:0.7rem; transition:all 0.2s; display:flex; align-items:center; justify-content:center; border-radius:4px;" title="Clear search"><i class="fas fa-times"></i></button>
                        </div>
                    </div>
                    <div class="preview-filter-container" style="display:flex; gap:4px; background:transparent; border:none; padding:4px; margin:0;">
                        <button id="previewFilterAll" class="preview-filter-btn active" onclick="credentialManager.setPreviewFilter('all')" style="width:28px; height:28px; display:flex; align-items:center; justify-content:center; border-radius:6px; background:var(--active); border:none; color:var(--primary); cursor:pointer; transition:all 0.3s; font-size:0.85rem;" title="All"><i class="fas fa-list-ol"></i></button>
                        <button id="previewFilterActive" class="preview-filter-btn" onclick="credentialManager.setPreviewFilter('active')" style="width:28px; height:28px; display:flex; align-items:center; justify-content:center; border-radius:6px; background:transparent; border:none; color:var(--text-secondary); cursor:pointer; transition:all 0.3s; font-size:0.85rem;" title="Active"><i class="fas fa-user-shield"></i></button>
                        <button id="previewFilterPending" class="preview-filter-btn" onclick="credentialManager.setPreviewFilter('pending')" style="width:28px; height:28px; display:flex; align-items:center; justify-content:center; border-radius:6px; background:transparent; border:none; color:var(--text-secondary); cursor:pointer; transition:all 0.3s; font-size:0.85rem;" title="Pending"><i class="fas fa-clock"></i></button>
                        <div class="active-filter-count" id="credentialFilterCount" style="margin-left:8px; display:flex; align-items:center; padding:0 8px; color:var(--primary); background:transparent; font-weight:600; font-size:0.75rem; justify-content:center; transition:all 0.3s ease;">
                            <span id="filterCountValue">0</span>
                        </div>
                    </div>
                </div>

                <!-- Delete confirmation container -->
                <div id="deleteConfirmationContainer"></div>

                <!-- Preview List -->
                <div id="previewContainer" style="border-top: 1px solid var(--border); height: 100%; overflow-y: auto;">
                    ${this.getPreviewContentHTML()}
                </div>
            </div>
        `;
    }

    // ============================================================
    //  PREVIEW CONTENT (with grouping and comments)
    // ============================================================

    getPreviewContentHTML() {
        if (this.lines.length === 0) {
            return `
                <div style="text-align: center; padding: 32px 16px; color: var(--muted); font-size: 0.8rem;">
                    <i class="fas fa-key" style="font-size: 2rem; margin-bottom: 12px; display: block; opacity: 0.3;"></i>
                    <h4 style="margin: 0 0 8px; font-weight: 500; font-size: 0.8rem;">No data to preview</h4>
                    <p style="margin: 0; font-size: 0.72rem;">Add lines using the input area above</p>
                </div>
            `;
        }

        // Filter lines based on search and filter
        let filteredLines = this.lines.filter(line => {
            let matchesSearch = true;
            if (this.currentSearchTerm) {
                const search = this.currentSearchTerm.toLowerCase();
                matchesSearch = (line.label || '').toLowerCase().includes(search) ||
                                (line.value || '').toLowerCase().includes(search) ||
                                (line.raw || '').toLowerCase().includes(search);
            }
            let matchesFilter = true;
            if (this.currentPreviewFilter !== 'all') {
                switch (this.currentPreviewFilter) {
                    case 'active': matchesFilter = !line.pending; break;
                    case 'pending': matchesFilter = line.pending; break;
                }
            }
            return matchesSearch && matchesFilter;
        });

        if (filteredLines.length === 0) {
            return `
                <div style="text-align: center; padding: 32px 16px; color: var(--muted); font-size: 0.8rem;">
                    <i class="fas fa-search" style="font-size: 2.4rem; margin-bottom: 12px; display: block; opacity: 0.3;"></i>
                    <h4 style="margin: 0 0 8px; font-weight: 500; font-size: 0.8rem;">No matching lines found</h4>
                    <p style="margin: 0; font-size: 0.72rem;">Try a different search or filter</p>
                </div>
            `;
        }

        // Group by blockId
        const groups = [];
        let currentGroup = null;
        for (const line of filteredLines) {
            if (line.blockId) {
                if (!currentGroup || currentGroup.blockId !== line.blockId) {
                    if (currentGroup) groups.push(currentGroup);
                    currentGroup = { blockId: line.blockId, lines: [] };
                }
                currentGroup.lines.push(line);
            } else {
                if (currentGroup) {
                    groups.push(currentGroup);
                    currentGroup = null;
                }
                groups.push({ blockId: null, lines: [line] });
            }
        }
        if (currentGroup) groups.push(currentGroup);

        let html = '';
        const showPasswords = this.showPasswords;

        for (const group of groups) {
            if (group.blockId) {
                html += `<div style="border: 1px dashed var(--primary); border-radius: 8px; padding: 8px 8px 8px 0; margin-bottom: 12px; background: rgba(56,189,248,0.03);">`;
            }
            for (const line of group.lines) {
                if (line.type === 'comment') {
                    html += `
                        <div style="background: rgba(100,100,100,0.1); border-left: 3px solid #666; padding: 4px 8px; margin-bottom: 6px; border-radius: 4px; color: var(--muted); font-style: italic; display: flex; align-items: center; gap: 8px; opacity: 0.7;">
                            <i class="fas fa-comment-slash" style="color: #666;"></i>
                            <span>${this.escapeHtml(line.value)}</span>
                            <span style="font-size: 0.6rem; background: #666; color: white; padding: 0 6px; border-radius: 10px;">disabled</span>
                        </div>
                    `;
                    continue;
                }

                if (line.type === 'empty') {
                    html += `
                        <div style="padding: 4px 8px; margin-bottom: 4px; color: var(--muted); border-radius: 4px; font-size: 0.7rem; display: flex; align-items: center; gap: 8px;">
                            <i class="fas fa-minus" style="color: var(--muted);"></i>
                            <span style="opacity: 0.5;">(empty)</span>
                        </div>
                    `;
                    continue;
                }

                // Field
                const isSecret = line.isSecret;
                let displayValue = line.value;
                if (isSecret && !showPasswords && !line.pending) {
                    displayValue = '••••••••••';
                }

                // URL detection (improved)
                let valueHtml = this.escapeHtml(displayValue);
                let isLink = false;
                let linkUrl = '';
                const rawValue = line.value || '';
                const urlPattern = /^(https?:\/\/[^\s]+)|(www\.[^\s]+)|([a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+\.[a-zA-Z]{2,}(?:\/|$|\s|$))/;
                if (urlPattern.test(rawValue)) {
                    isLink = true;
                    if (!/^https?:\/\//i.test(rawValue)) {
                        linkUrl = 'https://' + rawValue;
                    } else {
                        linkUrl = rawValue;
                    }
                }
                if (isLink) {
                    valueHtml = `<a href="${this.escapeHtml(linkUrl)}" target="_blank" style="color: var(--primary); text-decoration: underline;">${valueHtml}</a>`;
                }

                const icon = line.icon || 'fas fa-tag';

                // --- MAIN FIELD ITEM: add onclick to copy, and cursor:pointer ---
                html += `
                    <div class="preview-field-item" 
                        onclick="credentialManager.copyLineValue('${line.id}')"
                        style="
                            background: ${line.pending ? 'rgba(239,68,68,0.05)' : 'rgba(255,255,255,0.01)'};
                            border-radius: 6px;
                            padding: 6px 10px;
                            margin-bottom: 6px;
                            display: flex;
                            justify-content: space-between;
                            align-items: center;
                            transition: all 0.2s;
                            font-size: 0.8rem;
                            cursor: pointer;
                        ">
                        <div style="display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; pointer-events: none;">
                            <i class="${icon}" style="color: ${line.pending ? 'var(--danger)' : 'var(--primary)'}; font-size: 0.9rem; width: 20px; text-align: center;"></i>
                            <span style="font-weight: 600; color: ${line.pending ? 'var(--danger)' : 'var(--text-secondary)'}; font-size: 0.7rem; letter-spacing: 0.3px; min-width: 60px;">${this.escapeHtml(this.getBrandDisplayName(line.label, line.value))}</span>
                            <span style="
                                color: ${line.pending ? 'var(--danger)' : 'var(--text-primary)'};
                                font-family: monospace;
                                font-weight: 500;
                                word-break: break-all;
                                ${line.pending ? 'text-decoration: line-through;' : ''}
                                flex: 1;
                            ">${valueHtml}</span>
                            ${line.pending ? `<span style="font-size: 0.6rem; color: var(--danger); margin-left: 8px;"><i class="fas fa-clock"></i> Pending</span>` : ''}
                        </div>
                        <!-- Buttons: stop propagation so they don't trigger the field copy -->
                        <div style="display: flex; gap: 6px; margin-left: 12px; flex-shrink: 0;">
                            ${isSecret && !line.pending ? `
                                <button onclick="event.stopPropagation(); credentialManager.toggleSinglePassword(this, '${this.escapeHtml(line.value)}')" title="${showPasswords ? 'Hide' : 'Show'}" style="background:transparent; border:none; color:var(--text-secondary); cursor:pointer; padding: 2px 4px;">
                                    <i class="fas ${showPasswords ? 'fa-eye-slash' : 'fa-eye'}" style="font-size: 0.7rem;"></i>
                                </button>
                            ` : ''}
                            <button onclick="event.stopPropagation(); credentialManager.toggleLinePending('${line.id}')" title="${line.pending ? 'Activate' : 'Mark Pending'}" style="background:transparent; border:none; color:${line.pending ? 'var(--primary)' : 'var(--danger)'}; cursor:pointer; padding: 2px 4px;">
                                <i class="fas ${line.pending ? 'fa-play-circle' : 'fa-pause-circle'}" style="font-size: 0.7rem;"></i>
                            </button>
                            <button onclick="event.stopPropagation(); credentialManager.copyLineValue('${line.id}')" title="Copy value" style="background:transparent; border:none; color:var(--text-secondary); cursor:pointer; padding: 2px 4px;">
                                <i class="fas fa-copy" style="font-size: 0.7rem;"></i>
                            </button>
                        </div>
                    </div>
                `;
            }

            if (group.blockId) {
                html += `</div>`;
            }
        }

        return html;
    }

    // ============================================================
    //  SEARCH / FILTER (adapted)
    // ============================================================

    setPreviewFilter(filterType) {
        this.currentPreviewFilter = filterType;
        document.querySelectorAll('.preview-filter-btn').forEach(btn => {
            btn.classList.remove('active');
            btn.style.background = 'transparent';
            btn.style.borderColor = 'var(--border)';
            btn.style.color = 'var(--text-secondary)';
        });
        const activeBtn = document.getElementById(`previewFilter${filterType.charAt(0).toUpperCase() + filterType.slice(1)}`);
        if (activeBtn) {
            activeBtn.classList.add('active');
            activeBtn.style.background = 'var(--active)';
            activeBtn.style.borderColor = 'var(--active)';
            activeBtn.style.color = 'var(--primary)';
        }
        this.updatePreview();
        this.updateFilterCount();
        this.updateSearchResultsCount();
    }

    handlePreviewSearch() {
        if (this.searchDebounceTimer) clearTimeout(this.searchDebounceTimer);
        this.searchDebounceTimer = setTimeout(() => {
            const searchInput = document.getElementById('previewSearchInput');
            if (searchInput) {
                this.currentSearchTerm = searchInput.value.toLowerCase().trim();
                this.updatePreview();
                this.updateFilterCount();
                this.updateSearchResultsCount();
            }
        }, 300);
    }

    updateFilterCount() {
        const countElement = document.getElementById('filterCountValue');
        if (!countElement) return;
        let count = 0;
        for (const line of this.lines) {
            let matchesFilter = true;
            if (this.currentPreviewFilter !== 'all') {
                switch (this.currentPreviewFilter) {
                    case 'active': matchesFilter = !line.pending; break;
                    case 'pending': matchesFilter = line.pending; break;
                }
            }
            if (matchesFilter) count++;
        }
        countElement.textContent = count;
    }

    updateSearchResultsCount() {
        const searchCountDiv = document.getElementById('searchResultsCount');
        const searchResultSpan = document.getElementById('searchResultCountValue');
        if (!searchCountDiv || !searchResultSpan) return;
        let matchingCount = 0;
        for (const line of this.lines) {
            let matchesSearch = true;
            if (this.currentSearchTerm) {
                const search = this.currentSearchTerm.toLowerCase();
                matchesSearch = (line.label || '').toLowerCase().includes(search) ||
                                (line.value || '').toLowerCase().includes(search) ||
                                (line.raw || '').toLowerCase().includes(search);
            }
            if (matchesSearch) matchingCount++;
        }
        if (this.currentSearchTerm && matchingCount > 0) {
            searchResultSpan.textContent = matchingCount;
            searchCountDiv.style.display = 'flex';
            const clearBtn = document.getElementById('clearSearchBtn');
            if (clearBtn) {
                const newClearBtn = clearBtn.cloneNode(true);
                clearBtn.parentNode.replaceChild(newClearBtn, clearBtn);
                newClearBtn.addEventListener('click', () => {
                    const searchInput = document.getElementById('previewSearchInput');
                    if (searchInput) {
                        searchInput.value = '';
                        this.currentSearchTerm = '';
                        this.updatePreview();
                        this.updateFilterCount();
                        this.updateSearchResultsCount();
                        searchInput.focus();
                    }
                });
            }
        } else if (this.currentSearchTerm && matchingCount === 0) {
            searchResultSpan.textContent = '0';
            searchCountDiv.style.display = 'flex';
        } else {
            searchCountDiv.style.display = 'none';
        }
    }

    // ============================================================
    //  LINE ACTIONS
    // ============================================================

    toggleLinePending(lineId) {
        const line = this.lines.find(l => l.id === lineId);
        if (!line) return;
        line.pending = !line.pending;
        line.pendingAt = line.pending ? new Date().toISOString() : null;
        this.saveToStorage();
        this.updatePreview();
        this.saveSingleLineToFirebase(lineId);
        this.showNotification(`Line "${line.label}" ${line.pending ? 'marked pending' : 'activated'}`, 'success');
    }

    deleteLine(lineId) {
        const line = this.lines.find(l => l.id === lineId);
        if (!line) return;
        if (!confirm(`Delete this line?`)) return;
        this.lines = this.lines.filter(l => l.id !== lineId);
        this.saveToStorage();
        this.updateTextareaFromLines();
        this.updatePreview();
        this.updateFilterCount();
        this.saveAllLinesToFirebase();
        this.showNotification('Line deleted', 'success');
    }

    toggleSinglePassword(button, password) {
        event.stopPropagation();
        const previewItem = button.closest('.preview-field-item');
        const valueSpan = previewItem.querySelector('span:last-child');
        if (valueSpan.textContent === '••••••••••') {
            valueSpan.textContent = password;
            button.innerHTML = '<i class="fas fa-eye-slash"></i>';
        } else {
            valueSpan.textContent = '••••••••••';
            button.innerHTML = '<i class="fas fa-eye"></i>';
        }
    }

    // ============================================================
    //  PASSWORD VISIBILITY (global toggle)
    // ============================================================

    toggleAllPasswords() {
        this.showPasswords = !this.showPasswords;
        const toggleBtn = document.getElementById('togglePasswordVisibility');
        if (toggleBtn) {
            toggleBtn.innerHTML = this.showPasswords
                ? '<i class="fas fa-eye-slash"></i> Hide Passwords'
                : '<i class="fas fa-eye"></i> Show Passwords';
        }
        this.saveToStorage();
        this.updatePreview();
    }

    // ============================================================
    //  COPY & CLIPBOARD
    // ============================================================

    copyToClipboard(text) {
        if (!text) return;
        navigator.clipboard.writeText(text).then(() => {
            this.showNotification('Copied to clipboard', 'success');
        }).catch(() => {
            this.showNotification('Could not copy', 'error');
        });
    }

    // ============================================================
    //  UTILITY
    // ============================================================

    escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    showNotification(message, type = 'success') {
        if (window.toastManager) {
            window.toastManager.show(message, type);
        } else {
            console.log(`[${type.toUpperCase()}] ${message}`);
        }
    }

    // ============================================================
    //  UI EVENTS (realtime preview on input)
    // ============================================================

    attachUIEvents() {
        const textarea = document.getElementById('credentialTextarea');
        if (textarea) {
            textarea.addEventListener('input', () => {
                if (this.debounceTimer) clearTimeout(this.debounceTimer);
                this.debounceTimer = setTimeout(() => {
                    console.log('🔄 Textarea changed, updating preview...');
                    const text = textarea.value;
                    this.lines = this.parseTextToLines(text);
                    this.saveToStorage();
                    this.updatePreview();
                    this.updateFilterCount();
                    this.updateSearchResultsCount();
                }, 300);
            });
        }

        // Theme toggle
        const themeBtn = document.getElementById('cmToggleTheme');
        if (themeBtn) {
            themeBtn.addEventListener('click', () => {
                document.body.classList.toggle('light');
                const icon = themeBtn.querySelector('i');
                icon.className = document.body.classList.contains('light') ? 'fas fa-sun' : 'fas fa-moon';
                localStorage.setItem('credential-manager-theme', document.body.classList.contains('light') ? 'light' : 'dark');
            });
        }

        // Clear all
        const clearBtn = document.getElementById('cmClearAll');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (confirm('Clear all lines?')) {
                    this.lines = [];
                    this.saveToStorage();
                    this.updateTextareaFromLines();
                    this.updatePreview();
                    this.updateFilterCount();
                    this.showNotification('Cleared', 'success');
                }
            });
        }

        // Copy all (textarea content)
        const copyBtn = document.getElementById('cmCopyAll');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const textarea = document.getElementById('credentialTextarea');
                if (textarea && textarea.value.trim()) {
                    navigator.clipboard.writeText(textarea.value).then(() => {
                        this.showNotification('Copied to clipboard', 'success');
                    }).catch(() => {
                        this.showNotification('Could not copy', 'error');
                    });
                } else {
                    this.showNotification('Nothing to copy', 'warning');
                }
            });
        }

        // Toggle all passwords
        const togglePwBtn = document.getElementById('togglePasswordVisibility');
        if (togglePwBtn) {
            togglePwBtn.addEventListener('click', () => this.toggleAllPasswords());
        }

        // Load theme
        const savedTheme = localStorage.getItem('credential-manager-theme');
        if (savedTheme === 'light') {
            document.body.classList.add('light');
            if (themeBtn) themeBtn.querySelector('i').className = 'fas fa-sun';
        }

        // ---------- DRAGGABLE DIVIDER ----------
        const divider = document.getElementById('cmDivider');
        if (divider) {
            let isDragging = false;
            let startY = 0;
            let startHeight = 0;

            const onMouseMove = (e) => {
                if (!isDragging) return;
                const panel = document.getElementById('credentialInputPanel');
                if (!panel) return;
                const delta = e.clientY - startY;
                let newHeight = startHeight + delta;
                // Clamp between 80px and 550px
                newHeight = Math.max(80, Math.min(550, newHeight));
                panel.style.height = newHeight + 'px';
                e.preventDefault();
            };

            const onMouseUp = () => {
                if (!isDragging) return;
                isDragging = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
            };

            divider.addEventListener('mousedown', (e) => {
                isDragging = true;
                const panel = document.getElementById('credentialInputPanel');
                if (!panel) return;
                startY = e.clientY;
                startHeight = panel.offsetHeight;
                document.body.style.cursor = 'ns-resize';
                document.body.style.userSelect = 'none';
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                e.preventDefault();
            });
        }

        this.addDeleteStyles();
    }

    addDeleteStyles() {
        if (!document.getElementById('delete-styles')) {
            const style = document.createElement('style');
            style.id = 'delete-styles';
            style.textContent = `
                @keyframes slideDown {
                    from { opacity:0; transform:translateY(-10px); }
                    to { opacity:1; transform:translateY(0); }
                }
                @keyframes fadeOut {
                    from { opacity:1; transform:translateY(0); }
                    to { opacity:0; transform:translateY(-10px); }
                }
                .delete-confirmation-bar { animation: slideDown 0.2s ease; }
            `;
            document.head.appendChild(style);
        }
    }

    // ============================================================
    //  PREVIEW UPDATE
    // ============================================================

    updatePreview() {
        console.log('🔄 updatePreview() called');
        let container = document.getElementById('previewContainer');
        if (!container) {
            container = document.querySelector('#previewContainer');
        }
        if (!container) {
            console.warn('Preview container not found');
            return;
        }
        container.innerHTML = this.getPreviewContentHTML();
        const countEl = document.getElementById('previewCount');
        if (countEl) {
            countEl.textContent = this.lines.length;
        }
        console.log('✅ Preview updated');
    }

    // ============================================================
    //  CLEANUP
    // ============================================================

    async clearLocalData() {
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        if (this.syncTimer) clearTimeout(this.syncTimer);
        try {
            if (this.db) {
                const tx = this.db.transaction(['lines', 'syncMetadata'], 'readwrite');
                tx.objectStore('lines').clear();
                tx.objectStore('syncMetadata').clear();
            }
            this.lines = [];
            this.showPasswords = false;
            this.pendingOperations.clear();
            if (this.firebaseListeners.lines) {
                const homeDb = window.authModule?.getHomeDatabaseInstance();
                if (homeDb && homeDb.db) {
                    const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser?.phone);
                    if (encodedPhone) {
                        const ref = homeDb.db.ref(`userData/${encodedPhone}/lineData`);
                        ref.off('value', this.firebaseListeners.lines.value);
                    }
                }
            }
            this.firebaseListeners = {};
            this.initializeEmptyData();
            this.updateTextareaFromLines();
            this.updatePreview();
            return true;
        } catch (e) {
            console.error('Error clearing local data:', e);
            return false;
        }
    }

    async resetDataForLogout() {
        return this.clearLocalData();
    }


// Get brand display name (proper case)
getBrandDisplayName(label, value) {
    const lowerLabel = label.toLowerCase();
    if (this.SERVICE_BRANDS[lowerLabel]) {
        return this.SERVICE_BRANDS[lowerLabel].brand;
    }
    const lowerValue = value.toLowerCase();
    for (const [key, info] of Object.entries(this.SERVICE_BRANDS)) {
        if (lowerValue.includes(key)) {
            return info.brand;
        }
    }
    return label; // fallback to original
}

// (Optional) get full brand info
getBrandInfo(label, value) {
    const lowerLabel = label.toLowerCase();
    if (this.SERVICE_BRANDS[lowerLabel]) return this.SERVICE_BRANDS[lowerLabel];
    const lowerValue = value.toLowerCase();
    for (const [key, info] of Object.entries(this.SERVICE_BRANDS)) {
        if (lowerValue.includes(key)) return info;
    }
    return null;
}

// Get the primary brand for a block (first matching line)
getBlockBrandInfo(lines) {
    for (const line of lines) {
        if (line.type !== 'field') continue;
        const brand = this.getBrandInfo(line.label, line.value);
        if (brand) return brand;
    }
    return null;
}

getFieldIcon(label, value) {
    const lowerLabel = label.toLowerCase();
    if (this.FIELD_KEYWORDS[lowerLabel]) {
        return this.FIELD_KEYWORDS[lowerLabel].icon;
    }
    // Check SERVICE_BRANDS on label or value
    for (const [key, info] of Object.entries(this.SERVICE_BRANDS)) {
        if (lowerLabel === key || value.toLowerCase().includes(key)) {
            return info.icon;
        }
    }
    return 'fas fa-tag';
}

copyLineValue(lineId) {
    const line = this.lines.find(l => l.id === lineId);
    if (!line) return;
    const value = line.value || '';
    navigator.clipboard.writeText(value).then(() => {
        this.showNotification('Value copied to clipboard', 'success');
    }).catch(() => {
        this.showNotification('Failed to copy', 'error');
    });
}

}

// ============================================================
//  GLOBAL INSTANCE
// ============================================================

let credentialManager;

document.addEventListener('DOMContentLoaded', async function() {
    credentialManager = new CredentialManager();
    window.credentialManager = credentialManager;

    window.addEventListener('authLogout', function() {
        if (credentialManager) credentialManager.clearLocalData();
    });
    window.addEventListener('authSuccess', async () => {
        if (credentialManager) await credentialManager.initFirebaseSync();
    });

    setInterval(() => {
        if (credentialManager) credentialManager.saveToStorage();
    }, 30000);
});