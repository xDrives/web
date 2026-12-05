// ==============================================
// CONSOLIDATED AUTH & DATA MANAGER
// Firebase Authentication — Email / Password
// Exposed as BOTH window.authDataManager AND window.authModule
// + Real-time account-status monitoring
// ==============================================

class AuthDataManager {
    constructor() {
        this.firebaseConfig = {
            apiKey: "AIzaSyCoscHuPvdsqsxD4y5s9IrMLS_1YF1pmh4",
            authDomain: "db00-4775a.firebaseapp.com",
            databaseURL: "https://db00-4775a-default-rtdb.europe-west1.firebasedatabase.app",
            projectId: "db00-4775a",
            storageBucket: "db00-4775a.firebasestorage.app",
            messagingSenderId: "897714338833",
            appId: "1:897714338833:web:1d3f958c7d9d0f476d45b0",
            measurementId: "G-B4WBE1YW16"
        };

        this.app        = null;
        this.auth       = null;
        this.db         = null;
        this.masterDB   = null;

        // State
        this.isAuthenticated = false;
        this.currentUser     = null;
        this.userId          = null;
        this.encodedPhone    = null;

        // DOM
        this.authContainer = null;

        this.TIMEOUT_DURATION = 30000;
        this._signingUp       = false;

        // Real-time status listener
        this._statusRef      = null;
        this._statusListener = null;

        // Buffer so status errors survive the UI re-render on force-logout
        this._pendingAuthError = null;

        // Debounce handle for pre-signin email lookup
        this._emailWatcherTimer = null;

        this.init();
    }

    // ========== TIMEOUT HELPERS ==========
    withTimeout(promise, operationName = 'Operation') {
        let timeoutId;
        const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => {
                reject(new Error(`${operationName} timed out after ${this.TIMEOUT_DURATION / 1000} seconds.`));
            }, this.TIMEOUT_DURATION);
        });
        return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
    }

    async firebaseOperation(promise, operationName) {
        try {
            return await this.withTimeout(promise, operationName);
        } catch (error) {
            if (error.message.includes('timed out')) {
                throw new Error('Connection timeout. Please check your internet connection.');
            }
            throw error;
        }
    }

    // ========== INITIALIZATION ==========
    init() {
        try {
            const existing = firebase.apps.find(a => a.name === 'mainApp');
            this.app = existing || firebase.initializeApp(this.firebaseConfig, 'mainApp');
            this.auth = this.app.auth();
            this.db   = this.app.database();
            this.masterDB = this.db;
            console.log('Firebase initialized (auth + db):', this.firebaseConfig.projectId);
        } catch (error) {
            console.error('Failed to initialize Firebase:', error);
            this.showAuthUI('signin');
            return;
        }
        this.auth.onAuthStateChanged(user => this.handleAuthStateChange(user));
    }

    // ========== AUTH STATE ==========
    async handleAuthStateChange(firebaseUser) {
        if (this._signingUp) return;

        if (!firebaseUser) {
            this.teardownStatusListener();

            this.isAuthenticated = false;
            this.currentUser = null;
            this.userId = null;
            this.encodedPhone = null;
            localStorage.removeItem('currentUser');

            this.showAuthUI('signin');

            // ⬇️ Show any buffered status error AFTER the UI re-render cleared messages
            if (this._pendingAuthError) {
                const msg = this._pendingAuthError;
                this._pendingAuthError = null;
                // showForm() calls clearAuthMessages() synchronously;
                // this executes right after renderAuthUI completes.
                this.showAuthError('signin-error', msg);
            }

            window.dispatchEvent(new CustomEvent('authLogout'));
            return;
        }

        await this.loadAndActivateUser(firebaseUser);
    }

    async loadAndActivateUser(firebaseUser) {
        this.userId = firebaseUser.uid;
        this.encodedPhone = firebaseUser.uid;

        let profile = null;
        try {
            const snap = await this.firebaseOperation(
                this.getRef(`users/${this.userId}`).once('value'),
                'Loading profile'
            );
            profile = snap.exists() ? snap.val() : null;
        } catch (e) {
            console.warn('Profile fetch failed (offline?):', e);
        }

        if (!profile) {
            try {
                profile = await this.createUserProfile(firebaseUser);
            } catch (e) {
                console.error('Failed to create profile:', e);
                profile = { name: firebaseUser.displayName || firebaseUser.email.split('@')[0] };
            }
        }

        // ---- Status gates ----
        if (profile.status === 'suspended') {
            this._pendingAuthError = 'Your account has been suspended.';
            try { await this.auth.signOut(); } catch (_) {}
            return;
        }

        if (profile.status === 'deactivated') {
            const end = profile.deactivationEnd;
            if (end && Date.now() < end) {
                const days = Math.ceil((end - Date.now()) / 86400000);
                this._pendingAuthError = `Account deactivated. Try again in ${days} day(s).`;
                try { await this.auth.signOut(); } catch (_) {}
                return;
            }
            await this.reactivateAccount();
            profile.status = 'active';
            profile.deactivationEnd = null;
        }

        this.currentUser = {
            uid:         firebaseUser.uid,
            email:       firebaseUser.email,
            displayName: profile.displayName || profile.name || firebaseUser.displayName || 'User',
            name:        profile.name || profile.displayName || firebaseUser.displayName || 'User',
            status:      profile.status || 'active',
            role:        profile.role || 'user',
            ...profile
        };
        this.isAuthenticated = true;

        // Touch lastLogin
        this.getRef(`users/${this.userId}/lastLogin`)
            .set(firebase.database.ServerValue.TIMESTAMP)
            .catch(() => {});

        // ⬇️ Start realtime status monitoring BEFORE handing off to the app
        this.setupStatusListener();

        try { localStorage.setItem('currentUser', JSON.stringify(this.currentUser)); } catch (_) {}

        this.onAuthSuccess();
    }

    async createUserProfile(firebaseUser) {
        // ---- Hard guards: never let a malformed user object reach the DB ----
        if (!firebaseUser || !firebaseUser.uid) {
            throw new Error('createUserProfile: missing uid — user object may have been spread/copied incorrectly');
        }
        if (!firebaseUser.email) {
            throw new Error('createUserProfile: missing email');
        }

        const fallbackName = firebaseUser.email.split('@')[0];
        const displayName  = firebaseUser.displayName || fallbackName;

        const userData = {
            uid:         firebaseUser.uid,
            name:        displayName,
            displayName: displayName,
            email:       firebaseUser.email,
            status:      'active',
            role:        'user',
            createdAt:   firebase.database.ServerValue.TIMESTAMP,
            lastLogin:   firebase.database.ServerValue.TIMESTAMP,
            driveFolderName: firebaseUser.uid
        };

        await this.firebaseOperation(
            this.getRef(`users/${firebaseUser.uid}`).set(userData),
            'Creating user profile'
        );

        await this.firebaseOperation(
            this.getRef(`userData/${firebaseUser.uid}`).set({
                photos: {}, notes: {}, files: {},
                storage: { used: 0, total: 0 },
                createdAt: firebase.database.ServerValue.TIMESTAMP,
                updatedAt: firebase.database.ServerValue.TIMESTAMP
            }),
            'Initializing user data'
        );

        return userData;
    }

    async reactivateAccount() {
        if (!this.userId) return;
        try {
            await this.getRef(`users/${this.userId}`).update({
                status: 'active',
                deactivationStart: null,
                deactivationEnd: null,
                deactivationDuration: null,
                reactivatedAt: firebase.database.ServerValue.TIMESTAMP,
                updatedAt: firebase.database.ServerValue.TIMESTAMP
            });
            // Audit log — non-blocking
            this.getRef(`userActivity/${this.userId}/account_actions`).push({
                type: 'account_reactivated_auto',
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                reason: 'cooldown_period_ended'
            }).catch(() => {});
        } catch (e) {
            console.warn('Reactivate failed:', e);
        }
    }

    // ========== REAL-TIME STATUS MONITORING ==========
    /**
     * Listens to /users/{uid}. Any change (status, deactivationEnd, or other)
     * triggers _handleUserNodeChange which only acts on status transitions.
     * Started after login, torn down on logout / auth loss.
     */
    setupStatusListener() {
        this.teardownStatusListener();
        if (!this.userId || !this.db) return;

        this._statusRef = this.getRef(`users/${this.userId}`);
        this._statusListener = this._statusRef.on('value', (snap) => {
            if (!snap.exists()) return;
            this._handleUserNodeChange(snap.val());
        });
        console.log('Realtime status listener attached for', this.userId);
    }

    teardownStatusListener() {
        if (this._statusRef && this._statusListener) {
            try { this._statusRef.off('value', this._statusListener); } catch (_) {}
        }
        this._statusRef = null;
        this._statusListener = null;
    }

    _handleUserNodeChange(data) {
        if (!this.isAuthenticated || !this.currentUser) return;

        const status = data.status || 'active';

        if (status === 'suspended') {
            this._forceLogout('Your account has been suspended.');
            return;
        }

        if (status === 'deactivated') {
            const end = data.deactivationEnd;
            if (end && Date.now() < end) {
                const days = Math.ceil((end - Date.now()) / 86400000);
                this._forceLogout(`Account deactivated. Try again in ${days} day(s).`);
                return;
            }
            // Deactivation window has elapsed — reactivate
            this.reactivateAccount();
            this.currentUser.status = 'active';
            this.currentUser.deactivationEnd = null;
            try { localStorage.setItem('currentUser', JSON.stringify(this.currentUser)); } catch (_) {}
            return;
        }

        // status === 'active' (or anything else benign)
        if (this.currentUser.status !== status) {
            this.currentUser.status = status;
            try { localStorage.setItem('currentUser', JSON.stringify(this.currentUser)); } catch (_) {}
        }
    }

    _forceLogout(message) {
        if (!this.isAuthenticated) return;
        console.log('Force-logout:', message);
        this._pendingAuthError = message;
        try { this.auth.signOut(); } catch (_) {}
        // handleAuthStateChange(null) will finish teardown + display error
    }

    // ========== PRE-SIGNIN DEACTIVATION HINT ==========
    /**
     * Before the user submits sign-in, look up their profile by email
     * and show a deactivation banner if applicable.
     *
     * Note: requires the `users` node to be indexed on `email` for
     * efficiency — otherwise Firebase does a server-side scan (warns in
     * the console but still works). Add to your Realtime DB rules:
     *   "users": { ".indexOn": ["email"] }
     */
    async checkAndShowDeactivationStatusOnSignin(email) {
        const banner = document.getElementById('deactivation-status');
        const msgEl  = document.getElementById('deactivation-message');

        if (!email || !this.isValidEmail(email)) {
            banner?.classList.add('hidden');
            return false;
        }

        try {
            const snap = await this.getRef('users')
                .orderByChild('email')
                .equalTo(email.toLowerCase())
                .once('value');

            if (!snap.exists()) {
                banner?.classList.add('hidden');
                return false;
            }

            let userData = null;
            snap.forEach(child => { userData = child.val(); });
            if (!userData) { banner?.classList.add('hidden'); return false; }

            if (userData.status === 'deactivated' && userData.deactivationEnd) {
                const remainingMs = userData.deactivationEnd - Date.now();
                if (remainingMs > 0) {
                    const remainingDays = Math.ceil(remainingMs / 86400000);
                    const reactivationDate = new Date(userData.deactivationEnd).toLocaleDateString();
                    if (banner && msgEl) {
                        banner.classList.remove('hidden');
                        msgEl.textContent =
                            `Account deactivated for ${userData.deactivationDuration || 14} days. ` +
                            `Reactivated on ${reactivationDate} (${remainingDays} days remaining).`;
                    }
                    return true;
                }
            }

            banner?.classList.add('hidden');
            return false;
        } catch (err) {
            console.warn('Deactivation pre-check failed:', err);
            return false;
        }
    }

    // ========== DATABASE REFS ==========
    getRef(path = '') {
        if (!this.db) { console.error('Database not initialized'); return null; }
        return this.db.ref(path);
    }

    getUserDataRef(path = '') {
        if (!this.userId) { console.error('No user id available'); return null; }
        const fullPath = `userData/${this.userId}${path ? '/' + path : ''}`;
        return this.getRef(fullPath);
    }

    getUserProfileRef() {
        if (!this.userId) { console.error('No user id available'); return null; }
        return this.getRef(`users/${this.userId}`);
    }

    getUserPhotosRef()   { return this.getUserDataRef('photos'); }
    getUserNotesRef()    { return this.getUserDataRef('notes'); }
    getUserFilesRef()    { return this.getUserDataRef('files'); }
    getUserStorageRef()  { return this.getUserDataRef('storage'); }

    // ========== DATA OPERATIONS ==========
    async saveUserData(path, data) {
        const ref = this.getUserDataRef(path);
        if (!ref) throw new Error('Cannot get user data reference');
        return await this.firebaseOperation(ref.update(data), 'Saving user data');
    }

    async getUserData(path = '') {
        const ref = this.getUserDataRef(path);
        if (!ref) throw new Error('Cannot get user data reference');
        const snapshot = await this.firebaseOperation(ref.once('value'), 'Fetching user data');
        return snapshot.exists() ? snapshot.val() : null;
    }

    async pushUserData(path, data) {
        const ref = this.getUserDataRef(path);
        if (!ref) throw new Error('Cannot get user data reference');
        return await this.firebaseOperation(ref.push(data), 'Adding user data');
    }

    async removeUserData(path) {
        const ref = this.getUserDataRef(path);
        if (!ref) throw new Error('Cannot get user data reference');
        return await this.firebaseOperation(ref.remove(), 'Removing user data');
    }

    // ========== DRIVE (uid-based) ==========
    getDriveUserId() { return this.userId; }

    getDriveFolderName() {
        if (!this.currentUser) return null;
        return this.currentUser.driveFolderName || this.userId;
    }

    async saveDriveUserInfo() {
        if (!this.userId) return null;
        try {
            const folderData = {
                driveFolderId: this.userId,
                driveFolderName: this.userId,
                driveSetupDate: firebase.database.ServerValue.TIMESTAMP
            };
            await this.firebaseOperation(
                this.getUserProfileRef().update(folderData),
                'Saving Drive folder info'
            );
            return { success: true, userId: this.userId, folderId: this.userId, folderName: this.userId };
        } catch (error) {
            console.error('Error saving Drive folder info:', error);
            return null;
        }
    }

    async getDriveFolderInfo() {
        if (!this.userId) return null;
        try {
            const snapshot = await this.firebaseOperation(
                this.getUserProfileRef().once('value'),
                'Getting Drive folder info'
            );
            if (!snapshot.exists()) return null;
            const data = snapshot.val();
            return {
                success: true,
                userId: this.userId,
                folderId: data.driveFolderId || this.userId,
                folderName: data.driveFolderName || this.userId
            };
        } catch (error) {
            console.error('Error getting Drive folder info:', error);
            return null;
        }
    }

    // ========== AUTH HANDLERS ==========
     async handleSignup() {
        const name     = document.getElementById('signup-name').value.trim();
        const email    = document.getElementById('signup-email').value.trim().toLowerCase();
        const password = document.getElementById('signup-password').value;
        const confirm  = document.getElementById('signup-confirm').value;

        this.clearAuthMessages();

        if (!name || !email || !password || !confirm) {
            this.showAuthError('signup-error', 'Please fill in all fields');
            return;
        }
        if (!this.isValidEmail(email)) {
            this.showAuthError('signup-error', 'Please enter a valid email address');
            return;
        }
        if (password.length < 6) {
            this.showAuthError('signup-error', 'Password must be at least 6 characters');
            return;
        }
        if (password !== confirm) {
            this.showAuthError('signup-error', 'Passwords do not match');
            return;
        }

        this._signingUp = true;
        try {
            this.setButtonLoading('signup-btn', true, 'Creating account...');

            const cred = await this.firebaseOperation(
                this.auth.createUserWithEmailAndPassword(email, password),
                'Create account'
            );

            // Best-effort displayName on the Firebase Auth profile
            try { await cred.user.updateProfile({ displayName: name }); } catch (_) {}

            // ⚠️ Do NOT spread `cred.user` — uid/email are prototype getters
            // and would be lost. Pass an explicit object instead.
            await this.createUserProfile({
                uid:         cred.user.uid,
                email:       cred.user.email,
                displayName: name
            });

            this.setButtonLoading('signup-btn', false);

            // The real `cred.user` (with working uid) is what activates the session
            await this.loadAndActivateUser(cred.user);

        } catch (error) {
            console.error('Signup error:', error);
            this.setButtonLoading('signup-btn', false);
            this.showAuthError('signup-error', this.formatAuthError(error));
        } finally {
            this._signingUp = false;
        }
    }

    async handleSignin() {
        const email    = document.getElementById('signin-email').value.trim().toLowerCase();
        const password = document.getElementById('signin-password').value;

        this.clearAuthMessages();

        if (!email || !password) {
            this.showAuthError('signin-error', 'Please enter email and password');
            return;
        }
        if (!this.isValidEmail(email)) {
            this.showAuthError('signin-error', 'Please enter a valid email address');
            return;
        }

        try {
            this.setButtonLoading('signin-btn', true, 'Signing in...');
            await this.firebaseOperation(
                this.auth.signInWithEmailAndPassword(email, password),
                'Sign in'
            );
            // onAuthStateChanged takes over
            this.setButtonLoading('signin-btn', false);
        } catch (error) {
            console.error('Signin error:', error);
            this.setButtonLoading('signin-btn', false);
            this.showAuthError('signin-error', this.formatAuthError(error));
        }
    }

    async handleForgotPassword() {
        const email = document.getElementById('forgot-email').value.trim().toLowerCase();
        this.clearAuthMessages();

        if (!email) {
            this.showAuthError('forgot-error', 'Please enter your email');
            return;
        }
        if (!this.isValidEmail(email)) {
            this.showAuthError('forgot-error', 'Please enter a valid email address');
            return;
        }

        try {
            this.setButtonLoading('forgot-btn', true, 'Sending...');
            await this.firebaseOperation(
                this.auth.sendPasswordResetEmail(email),
                'Send reset email'
            );
            this.setButtonLoading('forgot-btn', false);
            this.showAuthSuccess('forgot-success',
                'If an account exists for that email, a reset link has been sent. Check your inbox.');
        } catch (error) {
            this.setButtonLoading('forgot-btn', false);
            if (error.code === 'auth/too-many-requests') {
                this.showAuthError('forgot-error', 'Too many attempts. Please try again later.');
            } else {
                this.showAuthSuccess('forgot-success',
                    'If an account exists for that email, a reset link has been sent.');
            }
        }
    }

    async logout() {
        console.log('Logging out...');
        this.teardownStatusListener();
        try { await this.auth.signOut(); } catch (e) { console.warn(e); }

        ['currentUser', 'authToken', 'app_settings', 'user_preferences']
            .forEach(k => localStorage.removeItem(k));

        this.isAuthenticated = false;
        this.currentUser = null;
        this.userId = null;
        this.encodedPhone = null;
        // onAuthStateChanged fires and shows signin UI + emits authLogout
    }

    clearAuthData() {
        this.teardownStatusListener();
        ['currentUser', 'authToken', 'app_settings', 'user_preferences']
            .forEach(k => localStorage.removeItem(k));
        this.isAuthenticated = false;
        this.currentUser = null;
        this.userId = null;
        this.encodedPhone = null;
    }

    // ========== UTILITIES ==========
    isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
    }

    formatAuthError(error) {
        const map = {
            // ---- Sign-in: wrong password OR unknown email ----
            // Firebase deliberately returns the SAME code for both to prevent
            // email enumeration. Both legacy and current codes are covered.
            'auth/invalid-login-credentials': 'Incorrect email or password.',
            'auth/invalid-credential':        'Incorrect email or password.',
            'auth/wrong-password':            'Incorrect email or password.',
            'auth/user-not-found':            'No account found with this email.',

            // ---- Other common auth errors ----
            'auth/email-already-in-use':      'This email is already registered. Try signing in.',
            'auth/invalid-email':             'Please enter a valid email address.',
            'auth/weak-password':             'Password too weak. Use at least 6 characters.',
            'auth/too-many-requests':         'Too many attempts. Please try again later.',
            'auth/network-request-failed':    'Network error. Please check your connection.',
            'auth/user-disabled':             'This account has been disabled.',
            'auth/missing-email':             'Please enter your email address.',
            'auth/operation-not-allowed':     'Email/password sign-in is not enabled. Contact support.',
            'auth/unauthorized-domain':       'This domain is not authorized for Firebase Auth. Contact support.'
        };
        return map[error.code] || (error.message || 'An unexpected error occurred.');
    }

    setButtonLoading(buttonId, isLoading, loadingText = 'Loading...') {
        const btn = document.getElementById(buttonId);
        if (!btn) return;
        if (isLoading) {
            btn.disabled = true;
            if (!btn.dataset.original) btn.dataset.original = btn.innerHTML;
            btn.innerHTML = loadingText;
        } else {
            btn.disabled = false;
            if (btn.dataset.original) {
                btn.innerHTML = btn.dataset.original;
                delete btn.dataset.original;
            }
        }
    }

    showAuthError(id, message) {
        const el = document.getElementById(id);
        if (el) { el.textContent = message; el.classList.remove('hidden'); }
    }

    showAuthSuccess(id, message) {
        const el = document.getElementById(id);
        if (el) { el.textContent = message; el.classList.remove('hidden'); }
    }

    clearAuthMessages() {
        document.querySelectorAll('.alert.error, .alert.success')
            .forEach(el => el.classList.add('hidden'));
    }

    escapeHtml(s) {
        if (s == null) return '';
        const div = document.createElement('div');
        div.textContent = String(s);
        return div.innerHTML;
    }

    // ========== AUTH UI ==========
    showAuthUI(initialForm = 'signin') {
        const mainContent   = document.querySelector('.main-content');
        const sidebar       = document.querySelector('.sidebar');
        const sidebarToggle = document.querySelector('.sidebar-toggle-fixed');
        if (mainContent)   mainContent.style.display = 'none';
        if (sidebar)       sidebar.style.display = 'none';
        if (sidebarToggle) sidebarToggle.style.display = 'none';

        if (!this.authContainer) {
            this.authContainer = document.createElement('div');
            this.authContainer.className = 'auth-overlay';
            this.authContainer.id = 'authOverlay';
            document.body.appendChild(this.authContainer);
        }
        this.authContainer.style.display = 'flex';
        this.renderAuthUI();
        this.showForm(initialForm);
    }

    renderAuthUI() {
        this.authContainer.innerHTML = `
            <div class="auth-container">
                <div class="auth-header">
                    <div class="app-title">
                        <span class="material-icons" style="font-size:24px;">health_and_safety</span>
                        <span>xDrive</span>
                    </div>
                    <p class="auth-subtitle">Secure Private Storage</p>
                </div>

                <div class="auth-card-modern">
                    <!-- SIGN IN -->
                    <div id="signin-form" class="auth-form">
                        <div class="form-header"><h2>Sign In</h2></div>

                        <div class="form-group">
                            <label class="form-label" for="signin-email">Email</label>
                            <input type="email" id="signin-email" class="form-input"
                                placeholder="you@example.com" autocomplete="email" required>
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="signin-password">Password</label>
                            <div class="password-input-group">
                                <input type="password" id="signin-password" class="form-input"
                                    placeholder="Enter your password" autocomplete="current-password">
                                <button type="button" class="toggle-pass-modern" data-target="signin-password">
                                    <span class="material-icons">visibility_off</span>
                                </button>
                            </div>
                        </div>

                        <div id="signin-error" class="alert error hidden"></div>
                        <div id="signin-success" class="alert success hidden"></div>

                        <div id="deactivation-status" class="alert warning hidden">
                            <span class="material-icons">timer</span>
                            <div>
                                <strong>Account Deactivated</strong>
                                <p id="deactivation-message"></p>
                            </div>
                        </div>

                        <div class="form-actions">
                            <button id="signin-btn" class="btn btn-primary">
                                <i class="fas fa-sign-in-alt"></i> Sign In
                            </button>
                        </div>

                        <div class="auth-links-modern">
                            <a id="show-forgot-password" class="auth-link-modern">Forgot Password?</a>
                            <a id="show-signup" class="auth-link-modern">Create Account</a>
                        </div>
                    </div>

                    <!-- SIGN UP -->
                    <div id="signup-form" class="auth-form">
                        <div class="auth-form-header">
                            <h2>Create Account</h2>
                            <a id="show-signin-arrow" class="back-link-modern">
                                <span class="material-icons">arrow_back</span> Back
                            </a>
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="signup-name">Full Name *</label>
                            <input type="text" id="signup-name" class="form-input"
                                placeholder="Your name" autocomplete="name">
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="signup-email">Email *</label>
                            <input type="email" id="signup-email" class="form-input"
                                placeholder="you@example.com" autocomplete="email">
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="signup-password">Password *</label>
                            <div class="password-input-group">
                                <input type="password" id="signup-password" class="form-input"
                                    placeholder="At least 6 characters" autocomplete="new-password">
                                <button type="button" class="toggle-pass-modern" data-target="signup-password">
                                    <span class="material-icons">visibility_off</span>
                                </button>
                            </div>
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="signup-confirm">Confirm Password *</label>
                            <div class="password-input-group">
                                <input type="password" id="signup-confirm" class="form-input"
                                    placeholder="Confirm password" autocomplete="new-password">
                                <button type="button" class="toggle-pass-modern" data-target="signup-confirm">
                                    <span class="material-icons">visibility_off</span>
                                </button>
                            </div>
                        </div>

                        <div id="signup-error" class="alert error hidden"></div>
                        <div id="signup-success" class="alert success hidden"></div>

                        <div class="form-actions">
                            <button id="signup-btn" class="btn btn-primary">
                                <i class="fas fa-user-plus"></i> Create Account
                            </button>
                        </div>

                        <div class="auth-footer-modern">
                            Already have an account? <a id="show-signin" class="auth-link-modern">Sign In</a>
                        </div>
                    </div>

                    <!-- FORGOT PASSWORD -->
                    <div id="forgot-form" class="auth-form">
                        <div class="auth-form-header">
                            <h2>Reset Password</h2>
                            <a id="back-to-signin" class="back-link-modern">
                                <span class="material-icons">arrow_back</span> Back
                            </a>
                        </div>

                        <div class="info-card-modern">
                            <span class="material-icons">info</span>
                            <p>Enter the email you signed up with. We'll send a reset link.</p>
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="forgot-email">Email</label>
                            <input type="email" id="forgot-email" class="form-input"
                                placeholder="you@example.com" autocomplete="email">
                        </div>

                        <div id="forgot-error" class="alert error hidden"></div>
                        <div id="forgot-success" class="alert success hidden"></div>

                        <div class="form-actions">
                            <button id="forgot-btn" class="btn btn-primary">
                                <i class="fas fa-paper-plane"></i> Send Reset Link
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.setupAuthEventListeners();
    }

    setupAuthEventListeners() {
        document.getElementById('show-signup')?.addEventListener('click', () => this.showForm('signup'));
        document.getElementById('show-signin')?.addEventListener('click', () => this.showForm('signin'));
        document.getElementById('show-signin-arrow')?.addEventListener('click', () => this.showForm('signin'));
        document.getElementById('show-forgot-password')?.addEventListener('click', () => this.showForm('forgot'));
        document.getElementById('back-to-signin')?.addEventListener('click', () => this.showForm('signin'));

        document.querySelectorAll('.toggle-pass-modern').forEach(btn => {
            btn.addEventListener('click', () => {
                const input = document.getElementById(btn.getAttribute('data-target'));
                const icon = btn.querySelector('.material-icons');
                if (!input) return;
                if (input.type === 'password') { input.type = 'text'; icon.textContent = 'visibility'; }
                else { input.type = 'password'; icon.textContent = 'visibility_off'; }
            });
        });

        document.getElementById('signin-btn')?.addEventListener('click', () => this.handleSignin());
        document.getElementById('signup-btn')?.addEventListener('click', () => this.handleSignup());
        document.getElementById('forgot-btn')?.addEventListener('click', () => this.handleForgotPassword());

        // Pre-signin deactivation hint (debounced lookup by email)
        const emailInput = document.getElementById('signin-email');
        if (emailInput) {
            emailInput.addEventListener('input', () => {
                if (this._emailWatcherTimer) clearTimeout(this._emailWatcherTimer);
                const email = emailInput.value.trim();
                if (!email || !this.isValidEmail(email)) {
                    document.getElementById('deactivation-status')?.classList.add('hidden');
                    return;
                }
                this._emailWatcherTimer = setTimeout(
                    () => this.checkAndShowDeactivationStatusOnSignin(email),
                    500
                );
            });
        }

        // ⬇️ Use `onkeypress` (not addEventListener) so repeated renders don't leak handlers
        if (this.authContainer) {
            this.authContainer.onkeypress = (e) => {
                if (e.key !== 'Enter') return;
                if (document.getElementById('signin-form')?.classList.contains('active')) this.handleSignin();
                else if (document.getElementById('signup-form')?.classList.contains('active')) this.handleSignup();
                else if (document.getElementById('forgot-form')?.classList.contains('active')) this.handleForgotPassword();
            };
        }
    }

    showForm(type) {
        document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
        document.getElementById(`${type}-form`)?.classList.add('active');
        this.clearAuthMessages();
        setTimeout(() => document.querySelector(`#${type}-form input`)?.focus(), 100);
    }

    // ========== SUCCESS HANDLER ==========
    onAuthSuccess() {
        if (this.authContainer) this.authContainer.style.display = 'none';

        const mainContent   = document.querySelector('.main-content');
        const sidebar       = document.querySelector('.sidebar');
        const sidebarToggle = document.querySelector('.sidebar-toggle-fixed');
        if (mainContent)   mainContent.style.display = 'block';
        if (sidebar)       sidebar.style.display = 'flex';
        if (sidebarToggle) sidebarToggle.style.display = 'flex';

        const detail = {
            user: this.currentUser,
            userId: this.userId,
            encodedPhone: this.userId,
            homeDatabaseUrl: this.firebaseConfig.databaseURL
        };

        window.dispatchEvent(new CustomEvent('authSuccess', { detail }));
        window.dispatchEvent(new CustomEvent('authReady',   { detail }));

        if (window.sidebarManager) {
            window.sidebarManager.loadUserData?.().then(() => {
                window.sidebarManager.updateUserProfile?.();
                window.sidebarManager.updateStorageInfo?.();
            });
        }
        if (window.settingsModule) {
            window.settingsModule.setUserData?.(this.currentUser);
            window.settingsModule.initFirebase?.();
        }
    }

    // ========== GETTERS (old API preserved) ==========
    isLoggedIn()       { return this.isAuthenticated && this.currentUser !== null; }
    getUser()          { return this.currentUser; }
    getDatabase()      { return this.db; }
    getMasterDB()      { return this.masterDB; }
    getAuth()          { return this.auth; }
    getEncodedPhone()  { return this.userId; }
    getUserId()        { return this.userId; }

    encodePhone(p) {
        if (!p) return null;
        return String(p).replace(/[.#$\[\]\/]/g, '_');
    }
}

// ==============================================
// DATA MANAGER (interface unchanged)
// ==============================================
class DataManager {
    constructor() {
        this.authManager = null;
        this.initialized = false;
    }

    init(authManager) {
        if (!authManager) { console.error('DataManager: Auth manager not available'); return; }
        this.authManager = authManager;
        this.initialized = true;
    }

    getRef(path = '')         { return this.authManager?.getRef(path); }
    getUserDataRef(path = '') { return this.authManager?.getUserDataRef(path); }
    getUserProfileRef()       { return this.authManager?.getUserProfileRef(); }
    getUserPhotosRef()        { return this.authManager?.getUserPhotosRef(); }
    getUserNotesRef()         { return this.authManager?.getUserNotesRef(); }
    getUserFilesRef()         { return this.authManager?.getUserFilesRef(); }
    getUserStorageRef()       { return this.authManager?.getUserStorageRef(); }

    async saveUserData(path, data) { return await this.authManager?.saveUserData(path, data); }
    async getUserData(path = '')   { return await this.authManager?.getUserData(path); }
    async pushUserData(path, data) { return await this.authManager?.pushUserData(path, data); }
    async removeUserData(path)     { return await this.authManager?.removeUserData(path); }

    isAuthenticated()  { return this.initialized && this.authManager?.isLoggedIn(); }
    getCurrentUser()   { return this.authManager?.getUser(); }
    getEncodedPhone()  { return this.authManager?.getEncodedPhone(); }
    getDriveUserId()   { return this.authManager?.getDriveUserId(); }
    async getDriveFolderInfo() { return await this.authManager?.getDriveFolderInfo(); }
}

// ==============================================
// GLOBAL INSTANCES
// ==============================================
let authDataManager;
const dataManager = new DataManager();
window.dataManager = dataManager;

document.addEventListener('DOMContentLoaded', function() {
    console.log('Initializing AuthDataManager (email auth)...');
    authDataManager = new AuthDataManager();

    window.authDataManager = authDataManager;
    window.authModule      = authDataManager;

    dataManager.init(authDataManager);

    window.addEventListener('authLogoutRequest', () => authDataManager?.logout());
    window.addEventListener('authSuccess', () => window.sidebarManager?.resetSidebar?.());
});