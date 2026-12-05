// Enhanced Settings Module - Adapted for Firebase Email/Password Auth
// (Recovery codes removed — password reset is handled by Firebase Auth)
class SettingsModule {
    // ========== 1. CONSTRUCTOR & PROPERTIES ==========
    constructor() {
        this.currentSection = 'profile';
        this.userData = null;
        this.userId = null;              // Firebase UID
        this.handlePasswordChange = this.handlePasswordChange.bind(this);
    }

    // ========== 2. INITIALIZATION ==========
    async initSettings() {
        try {
            const authManager = window.authDataManager;

            if (authManager && authManager.isLoggedIn && authManager.isLoggedIn()) {
                this.userData = authManager.getUser();
                this.userId = authManager.getUserId();
                console.log('Settings module initialized via authDataManager');
                return true;
            }

            this.loadUserDataFromStorage();
            return !!this.userData;
        } catch (error) {
            console.error('Error initializing settings module:', error);
            return false;
        }
    }

    getDB() {
        if (window.authDataManager && window.authDataManager.getDatabase) {
            return window.authDataManager.getDatabase();
        }
        return null;
    }

    getAuth() {
        if (window.authDataManager && window.authDataManager.getAuth) {
            return window.authDataManager.getAuth();
        }
        return null;
    }

    getRef(path = '') {
        if (window.authDataManager && window.authDataManager.getRef) {
            return window.authDataManager.getRef(path);
        }
        return null;
    }

    /** Canonical user id — Firebase UID. */
    getUserId() {
        if (this.userId) return this.userId;
        if (window.authDataManager && window.authDataManager.getUserId) {
            return window.authDataManager.getUserId();
        }
        return null;
    }

    /** Legacy alias — several old callers use this name. */
    getEncodedPhone() {
        return this.getUserId();
    }

    async reauthUser(password) {
        const auth = this.getAuth();
        const user = auth && auth.currentUser;
        if (!user) throw new Error('No authenticated user. Please sign in again.');
        if (!user.email) throw new Error('Account has no email for reauthentication.');

        const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
        await user.reauthenticateWithCredential(credential);
        return user;
    }

    formatAuthError(error, fallback = 'Something went wrong. Please try again.') {
        const map = {
            'auth/wrong-password':        'Current password is incorrect.',
            'auth/invalid-credential':    'Current password is incorrect.',
            'auth/weak-password':         'New password is too weak.',
            'auth/requires-recent-login': 'Please sign in again to complete this action.',
            'auth/network-request-failed':'Network error. Check your connection.',
            'auth/too-many-requests':     'Too many attempts. Try again later.'
        };
        return map[error.code] || error.message || fallback;
    }

    ensureNavbarActiveState() {
        if (window.xDrive && window.xDrive.currentPage) {
            const activePage = window.xDrive.currentPage;
            const menuItem = document.querySelector(`.navbar-menu .menu-item[data-page="${activePage}"]`);
            if (menuItem && window.xDrive.setActiveMenuItem) {
                window.xDrive.setActiveMenuItem(menuItem);
            }
        }
    }

    // ========== 3. PASSWORD STRENGTH UTILITIES ==========
    updatePasswordStrength(password) {
        if (!password) {
            return { strength: 0, text: 'None', color: 'var(--danger)', width: '0%' };
        }
        let strength = 0;
        if (password.length >= 4) strength += 20;
        if (password.length >= 6) strength += 20;
        if (password.length >= 8) strength += 20;
        if (/[a-z]/.test(password)) strength += 10;
        if (/[A-Z]/.test(password)) strength += 10;
        if (/\d/.test(password)) strength += 10;
        if (/[!@#$%^&*(),.?":{}|<>]/.test(password)) strength += 10;
        strength = Math.min(strength, 100);

        let text, color;
        if (strength < 30) { text = 'Weak'; color = 'var(--danger)'; }
        else if (strength < 70) { text = 'Fair'; color = 'var(--warning)'; }
        else { text = 'Strong'; color = 'var(--success)'; }

        return { strength, text, color, width: `${strength}%` };
    }

    checkPasswordStrength(password) {
        const hasEnoughLength = password.length >= 8;
        const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
        const hasNumbers = /\d/.test(password);
        const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);
        return [hasEnoughLength, hasMixedCase, hasNumbers, hasSpecial].filter(Boolean).length >= 3;
    }

    setupPasswordVisibilityToggles(container) {
        const toggleButtons = container.querySelectorAll('.toggle-password-btn, .toggle-password-visibility');
        toggleButtons.forEach(btn => {
            const newBtn = btn.cloneNode(true);
            btn.parentNode.replaceChild(newBtn, btn);
            newBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const targetId = newBtn.getAttribute('data-target');
                let input = targetId ? document.getElementById(targetId) : null;
                if (!input) {
                    input = newBtn.closest('.password-input-group')?.querySelector('input')
                         || newBtn.parentElement?.querySelector('input');
                }
                if (input) {
                    const icon = newBtn.querySelector('.fas');
                    if (icon) {
                        if (input.type === 'password') {
                            input.type = 'text';
                            icon.classList.remove('fa-eye');
                            icon.classList.add('fa-eye-slash');
                        } else {
                            input.type = 'password';
                            icon.classList.remove('fa-eye-slash');
                            icon.classList.add('fa-eye');
                        }
                    }
                }
            });
        });
    }

    setUserData(userData) {
        this.userData = userData;
        if (window.authDataManager && window.authDataManager.getUserId) {
            this.userId = window.authDataManager.getUserId();
        }
        console.log('User data set in settings module');
    }

    // ========== 4. LOAD USER DATA FROM STORAGE ==========
    loadUserDataFromStorage() {
        try {
            const userDataStr = localStorage.getItem('currentUser');
            if (userDataStr) {
                this.userData = JSON.parse(userDataStr);
                this.userId = this.userData.uid || this.userId;
            }
        } catch (error) {
            console.error('Error loading user data:', error);
        }
    }

    // ========== 5. DATABASE HOOKS ==========
    async initFirebase() {
        console.log('Settings module using authDataManager single database');
    }

    async fetchDbApps() { this.dbApps = []; }
    getUserHomeDatabase() { return null; }

    getDeviceInfo() {
        return {
            platform: navigator.platform,
            language: navigator.language,
            screen: `${window.screen.width}x${window.screen.height}`
        };
    }

    async getClientIP() {
        try {
            const response = await fetch('https://api.ipify.org?format=json');
            const data = await response.json();
            return data.ip;
        } catch { return 'unknown'; }
    }

    // ========== 6. UI RENDERING ==========
    async render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) { console.error('Settings container not found:', containerId); return; }

        try {
            await this.initSettings();
            if (!this.userData) this.loadUserDataFromStorage();

            container.innerHTML = this.getSettingsHTML();
            this.setupSettingsEventListeners();
            this.showSection(this.currentSection);
            this.populateFormData();
            this.initializeCustomDropdowns();
        } catch (error) {
            console.error('Error rendering settings module:', error);
        }
    }

    getSettingsHTML() {
        const userName = this.userData?.name || 'User';
        const userEmail = this.userData?.email || 'Not set';
        const accountCreated = this.userData?.createdAt
            ? new Date(this.userData.createdAt).toLocaleDateString() : 'N/A';
        const lastLogin = this.userData?.lastLogin
            ? new Date(this.userData.lastLogin).toLocaleString() : 'N/A';

        return `
            <div class="settings-container">
                <div class="module-card">
                    <div class="module-icon" style="color: var(--primary);">
                        <i class="fas fa-cog"></i>
                    </div>
                    <div class="module-info">
                        <div class="module-title">Account Settings</div>
                        <div class="module-description">Manage your account information and security</div>
                    </div>
                </div>
                <div class="settings-grid">
                    <div class="settings-sidebar">
                        <div class="settings-nav-item active" data-section="profile">
                            <i class="fas fa-user settings-nav-icon"></i>
                            <span class="settings-nav-text">Profile</span>
                        </div>
                        <div class="settings-nav-item" data-section="security">
                            <i class="fas fa-lock settings-nav-icon"></i>
                            <span class="settings-nav-text">Password</span>
                        </div>
                        <div class="settings-nav-item danger" data-section="danger">
                            <i class="fas fa-exclamation-triangle settings-nav-icon"></i>
                            <span class="settings-nav-text">Danger Zone</span>
                        </div>
                    </div>
                    <div class="settings-content">
                        <div class="settings-message success" id="settingsSuccess" style="display: none;">
                            <i class="fas fa-check-circle"></i>
                            <span id="successMessage"></span>
                        </div>
                        <div class="settings-message error" id="settingsError" style="display: none;">
                            <i class="fas fa-exclamation-circle"></i>
                            <span id="errorMessage"></span>
                        </div>

                        <!-- Profile Section -->
                        <div class="settings-section active" id="profile-section">
                            <div class="section-card">
                                <div class="section-card-header">
                                    <div class="section-card-title">
                                        <i class="fas fa-user"></i>
                                        <span>Profile Information</span>
                                    </div>
                                    <div class="section-card-badge">
                                        <i class="fas fa-edit"></i>
                                        Update your personal details
                                    </div>
                                </div>
                                <div class="section-card-content" id="profileForm">
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label class="form-label" for="fullName">Full Name *</label>
                                            <input type="text" id="fullName" class="form-input"
                                                value="${userName}" required>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label" for="currentEmail">Email</label>
                                            <input type="email" id="currentEmail" class="form-input"
                                                value="${userEmail}" readonly>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label">Account Created</label>
                                            <div class="readonly-field">${accountCreated}</div>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label">Last Login</label>
                                            <div class="readonly-field">${lastLogin}</div>
                                        </div>
                                    </div>
                                    <div class="form-actions">
                                        <button type="submit" class="btn btn-primary" id="saveProfileBtn">
                                            Save Profile Changes
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Security/Password Section -->
                        <div class="settings-section" id="security-section">
                            <div class="section-card">
                                <div class="section-card-header">
                                    <div class="section-card-title">
                                        <i class="fas fa-lock"></i>
                                        <span>Update Password</span>
                                    </div>
                                    <div class="section-card-badge">
                                        <i class="fas fa-shield-alt"></i>
                                        Required
                                    </div>
                                </div>
                                <form class="section-card-content" id="passwordForm">
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label class="form-label" for="currentPassword">Current Password</label>
                                            <div class="password-input-group">
                                                <input type="password" id="currentPassword"
                                                    class="form-input" required
                                                    placeholder="Enter your current password"
                                                    autocomplete="current-password">
                                                <button type="button" class="toggle-password-btn"
                                                        data-target="currentPassword">
                                                    <i class="fas fa-eye"></i>
                                                </button>
                                            </div>
                                            <div class="form-help">You must enter your current password to make changes</div>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label" for="newPassword">New Password</label>
                                            <div class="password-input-group">
                                                <input type="password" id="newPassword"
                                                    class="form-input" required
                                                    placeholder="Enter new password (min 6 characters)"
                                                    autocomplete="new-password">
                                                <button type="button" class="toggle-password-btn"
                                                        data-target="newPassword">
                                                    <i class="fas fa-eye"></i>
                                                </button>
                                            </div>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label" for="confirmPassword">Confirm New Password</label>
                                            <div class="password-input-group">
                                                <input type="password" id="confirmPassword"
                                                    class="form-input" required
                                                    placeholder="Re-enter new password"
                                                    autocomplete="new-password">
                                                <button type="button" class="toggle-password-btn"
                                                        data-target="confirmPassword">
                                                    <i class="fas fa-eye"></i>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="form-actions">
                                        <button type="submit" class="btn btn-primary" id="changePasswordBtn">
                                            Change Password
                                        </button>
                                        <button type="button" class="btn btn-secondary" id="cancelPasswordBtn">
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            </div>
                            <div class="info">
                                <div class="info-header">
                                    <i class="fas fa-info-circle"></i>
                                    <h3>Forgot your password?</h3>
                                </div>
                                <div class="info-content">
                                    <p>Use the <strong>"Forgot Password?"</strong> link on the sign-in screen to receive a password reset email from Firebase Auth.</p>
                                    <p>Password Requirements</p>
                                    <ul>
                                        <li>Must be at least 6 characters long</li>
                                        <li>For security, use a strong password</li>
                                    </ul>
                                </div>
                            </div>
                        </div>

                        <!-- Danger Zone Section -->
                        <div class="settings-section" id="danger-section">
                            <div class="section-card" style="border: 1px solid rgba(185, 45, 45, 0.4);">
                                <div class="section-card-header" style="background: rgba(220, 38, 38, 0.08); border-bottom-color: rgba(185, 45, 45, 0.4);">
                                    <div class="section-card-title">
                                        <i class="fas fa-exclamation-triangle" style="color: var(--danger);"></i>
                                        <span style="color: var(--danger);">Danger Zone</span>
                                    </div>
                                    <div class="section-card-badge" style="background: rgba(220, 38, 38, 0.15); color: var(--danger);">
                                        <i class="fas fa-exclamation-circle"></i>
                                        Irreversible
                                    </div>
                                </div>

                                <div class="section-option danger-option" id="logoutOption" data-action="logout">
                                    <div class="section-option-info">
                                        <div class="section-option-icon" style="background: rgba(220, 38, 38, 0.15);">
                                            <i class="fas fa-sign-out-alt warning" style="color: var(--danger);"></i>
                                        </div>
                                        <div>
                                            <div class="section-option-label">Logout Account</div>
                                            <div class="section-option-desc">Sign out from this device and return to the login screen</div>
                                        </div>
                                    </div>
                                    <i class="fas fa-chevron-right action-indicator"></i>
                                </div>

                                <div class="section-option-container danger-confirmation-container" id="logoutConfirmation" style="display: none;">
                                    <p>Are you sure you want to logout? You will need to sign in again to access your account.</p>
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label class="form-label" for="logoutConfirmText">Confirm</label>
                                            <input type="text" id="logoutConfirmText" class="form-input" placeholder="LOGOUT" required>
                                            <div class="form-help">Type "LOGOUT" to confirm *</div>
                                        </div>
                                    </div>
                                    <div class="confirmation-actions">
                                        <button type="button" class="btn btn-danger" id="confirmLogoutBtn">
                                            <i class="fas fa-sign-out-alt"></i> Logout
                                        </button>
                                        <button type="button" class="btn btn-secondary" id="cancelLogoutBtn">Cancel</button>
                                    </div>
                                </div>

                                <div class="section-divider"></div>

                                <div class="section-option danger-option" id="deactivateOption" data-action="deactivate">
                                    <div class="section-option-info">
                                        <div class="section-option-icon" style="background: rgba(220, 38, 38, 0.15);">
                                            <i class="fas fa-pause-circle warning" style="color: var(--danger);"></i>
                                        </div>
                                        <div>
                                            <div class="section-option-label">Deactivate Account</div>
                                            <div class="section-option-desc">Temporarily disable your account. You can reactivate it later.</div>
                                        </div>
                                    </div>
                                    <i class="fas fa-chevron-right action-indicator"></i>
                                </div>

                                <div class="section-option-container danger-confirmation-container" id="deactivateConfirmation" style="display: none;">
                                    <p><strong>During this period:</strong></p>
                                    <ul class="section-card-li">
                                        <li>You will be immediately logged out</li>
                                        <li>You cannot log in until the cooldown period ends</li>
                                        <li>Account will automatically reactivate after the selected period</li>
                                    </ul>
                                    <div class="cool-down-duration">
                                        <h4>Select Deactivation Duration:</h4>
                                        <div class="duration-options">
                                            <button type="button" class="btn duration-btn ${this.userData?.deactivationDuration === 14 ? 'active' : ''}" data-days="14">14 Days</button>
                                            <button type="button" class="btn duration-btn ${this.userData?.deactivationDuration === 30 ? 'active' : ''}" data-days="30">30 Days</button>
                                        </div>
                                        <input type="hidden" id="deactivateDuration" value="14">
                                    </div>
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label class="form-label" for="deactivatePassword">Current Password *</label>
                                            <input type="password" id="deactivatePassword" class="form-input" placeholder="Enter your current password to confirm" required>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label" for="deactivateConfirmText">Confirm</label>
                                            <input type="text" id="deactivateConfirmText" class="form-input" placeholder="DEACTIVATE" required>
                                            <div class="form-help">Type "DEACTIVATE" to confirm *</div>
                                        </div>
                                    </div>
                                    <div class="confirmation-actions">
                                        <button type="button" class="btn btn-danger" id="confirmDeactivateBtn">
                                            <i class="fas fa-ban"></i> Deactivate
                                        </button>
                                        <button type="button" class="btn btn-secondary" id="cancelDeactivateBtn">Cancel</button>
                                    </div>
                                </div>

                                <div class="section-divider"></div>

                                <div class="section-option danger-option" id="deleteOption" data-action="delete">
                                    <div class="section-option-info">
                                        <div class="section-option-icon" style="background: rgba(220, 38, 38, 0.15);">
                                            <i class="fas fa-trash-alt danger" style="color: var(--danger);"></i>
                                        </div>
                                        <div>
                                            <div class="section-option-label">Permanently Delete Account</div>
                                            <div class="section-option-desc">Completely remove your account and all associated data. This cannot be undone.</div>
                                        </div>
                                    </div>
                                    <i class="fas fa-chevron-right action-indicator"></i>
                                </div>

                                <div class="section-option-container danger-confirmation-container" id="deleteConfirmation" style="display: none;">
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label class="form-label" for="deletePassword">Current Password *</label>
                                            <input type="password" id="deletePassword" class="form-input" placeholder="Enter your current password to confirm" required>
                                            <div class="form-help"><p>This action <strong>cannot be undone</strong>. All your data will be permanently deleted.</p></div>
                                        </div>
                                        <div class="form-group">
                                            <label class="form-label" for="deleteConfirmationText">Confirm</label>
                                            <input type="text" id="deleteConfirmationText" class="form-input" placeholder="DELETE MY ACCOUNT" required>
                                            <div class="form-help">Type "DELETE MY ACCOUNT" to confirm *</div>
                                        </div>
                                    </div>
                                    <div class="form-group checkbox-group">
                                        <input type="checkbox" id="deleteAgreement" required>
                                        <label for="deleteAgreement">
                                            <p><strong> I understand that:</strong></p>
                                            <ul class="section-card-li">
                                                <li>This action is permanent and cannot be reversed</li>
                                                <li>I will lose access to all my files, photos, and notes</li>
                                                <li>I cannot recover my account after deletion</li>
                                            </ul>
                                        </label>
                                    </div>
                                    <div class="confirmation-actions">
                                        <button type="button" class="btn btn-danger" id="confirmDeleteBtn">
                                            <i class="fas fa-trash"></i> Delete
                                        </button>
                                        <button type="button" class="btn btn-secondary" id="cancelDeleteBtn">Cancel</button>
                                    </div>
                                </div>
                            </div>
                            <div class="info">
                                <div class="info-header">
                                    <i class="fas fa-exclamation-triangle"></i>
                                    <h3>Important Security Notice</h3>
                                </div>
                                <div class="info-content">
                                    <p><strong>Important:</strong> These actions are permanent and cannot be reversed.</p>
                                    <p>Before taking any action, please:</p>
                                    <ul>
                                        <li>Make sure you have saved any important information</li>
                                        <li>Consider deactivating your account instead of deleting it</li>
                                        <li>Understand that support cannot recover deleted accounts</li>
                                    </ul>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    // ========== 7. SECTION MANAGEMENT ==========
    showSection(section) {
        document.querySelectorAll('.settings-nav-item').forEach(item => item.classList.remove('active'));
        document.querySelector(`[data-section="${section}"]`)?.classList.add('active');

        document.querySelectorAll('.settings-section').forEach(el => el.classList.remove('active'));
        document.getElementById(`${section}-section`)?.classList.add('active');

        this.currentSection = section;

        if (section !== 'security') this.resetPasswordForm();
    }

    // ========== 8. FORM HANDLING ==========
    async handleProfileSave(e) {
        e.preventDefault();
        if (!this.checkAccountStatus()) return;

        const db = this.getDB();
        const userId = this.getUserId();
        if (!db || !userId) {
            this.showError('Database not available. Please refresh the page.');
            return;
        }

        const fullName = document.getElementById('fullName').value.trim();
        if (!fullName) { this.showError('Full name is required.'); return; }

        try {
            this.showLoading('saveProfileBtn', 'Saving...');
            this.hideMessages();

            await db.ref(`users/${userId}`).update({
                name: fullName,
                displayName: fullName,
                updatedAt: firebase.database.ServerValue.TIMESTAMP
            });

            const auth = this.getAuth();
            if (auth?.currentUser) {
                try { await auth.currentUser.updateProfile({ displayName: fullName }); } catch (_) {}
            }

            this.userData.name = fullName;
            this.userData.displayName = fullName;
            this.userData.updatedAt = Date.now();
            localStorage.setItem('currentUser', JSON.stringify(this.userData));

            if (window.authDataManager?.currentUser) {
                window.authDataManager.currentUser.name = fullName;
                window.authDataManager.currentUser.displayName = fullName;
            }

            if (window.sidebarManager) window.sidebarManager.updateUserProfile?.();
            if (window.xDrive && window.xDrive.updateUserAvatar) window.xDrive.updateUserAvatar();

            this.showSuccess('Profile updated successfully!');
        } catch (error) {
            console.error('Profile update error:', error);
            this.showError('Failed to update profile. Please try again.');
        } finally {
            this.hideLoading('saveProfileBtn', 'Save Profile Changes');
        }
    }

    async handlePasswordChange(e) {
        e.preventDefault();
        if (!this.checkAccountStatus()) return;

        const currentPassword = document.getElementById('currentPassword').value;
        const newPassword = document.getElementById('newPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;

        if (!currentPassword || !newPassword || !confirmPassword) {
            this.showError('Please fill in all password fields.'); return;
        }
        if (newPassword.length < 6) {
            this.showError('New password must be at least 6 characters.'); return;
        }
        if (newPassword !== confirmPassword) {
            this.showError('New passwords do not match.'); return;
        }
        if (currentPassword === newPassword) {
            this.showError('New password must be different from current password.'); return;
        }

        try {
            this.showLoading('changePasswordBtn', 'Verifying...');
            this.hideMessages();

            const user = await this.reauthUser(currentPassword);

            this.showLoading('changePasswordBtn', 'Updating...');
            await user.updatePassword(newPassword);

            await this.logPasswordChange(this.getUserId());

            this.showSuccess('Password changed successfully!');
            this.resetPasswordForm();
            setTimeout(() => this.showSection('profile'), 1500);
        } catch (error) {
            console.error('Password change error:', error);
            this.showError(this.formatAuthError(error, 'Failed to change password. Please try again.'));
        } finally {
            this.hideLoading('changePasswordBtn', 'Change Password');
        }
    }

    populateFormData() {
        if (!this.userData) return;
        const emailInput = document.getElementById('currentEmail');
        if (emailInput) emailInput.value = this.userData.email || '';
    }

    resetPasswordForm() {
        const form = document.getElementById('passwordForm');
        if (form) form.reset();
    }

    // ========== 9. DANGER ZONE ==========
    showLogoutConfirmation() {
        this.hideDeactivateConfirmation();
        this.hideDeleteConfirmation();
        const el = document.getElementById('logoutConfirmation');
        if (el) {
            el.style.display = 'block';
            const input = document.getElementById('logoutConfirmText');
            if (input) { input.value = ''; input.focus(); }
        }
    }

    hideLogoutConfirmation() {
        const el = document.getElementById('logoutConfirmation');
        if (el) el.style.display = 'none';
        const input = document.getElementById('logoutConfirmText');
        if (input) input.value = '';
    }

    async confirmLogout() {
        const confirmText = document.getElementById('logoutConfirmText')?.value || '';
        if (confirmText !== 'LOGOUT') {
            this.showError('Please type "LOGOUT" exactly as shown to confirm.'); return;
        }
        try {
            this.showLoading('confirmLogoutBtn', 'Logging out...');
            await new Promise(r => setTimeout(r, 300));
            if (window.authDataManager?.logout) window.authDataManager.logout();
            else { localStorage.clear(); sessionStorage.clear(); window.location.reload(); }
        } catch (error) {
            console.error('Logout error:', error);
            this.showError('Failed to logout. Please try again.');
            this.hideLoading('confirmLogoutBtn', 'Logout');
        }
    }

    showDeactivateConfirmation() {
        this.hideDeleteConfirmation();
        this.hideLogoutConfirmation();

        const el = document.getElementById('deactivateConfirmation');
        if (el) {
            el.style.display = 'block';
            const savedDuration = this.userData?.deactivationDuration || 14;
            el.querySelectorAll('.duration-btn').forEach(btn => {
                const days = parseInt(btn.getAttribute('data-days'));
                if (days === savedDuration) btn.classList.add('active');
                else btn.classList.remove('active');
            });
        }
        const pw = document.getElementById('deactivatePassword');
        const txt = document.getElementById('deactivateConfirmText');
        if (pw) pw.value = '';
        if (txt) txt.value = '';
    }

    hideDeactivateConfirmation() {
        const el = document.getElementById('deactivateConfirmation');
        if (el) el.style.display = 'none';
        const pw = document.getElementById('deactivatePassword');
        const txt = document.getElementById('deactivateConfirmText');
        if (pw) pw.value = '';
        if (txt) txt.value = '';
    }

    async deactivateAccount() {
        const password = document.getElementById('deactivatePassword').value;
        const confirmationText = document.getElementById('deactivateConfirmText').value;
        const durationElement = document.getElementById('deactivateDuration');
        const durationDays = durationElement ? parseInt(durationElement.value) : 14;

        if (!password) { this.showError('Please enter your current password.'); return; }
        if (confirmationText !== 'DEACTIVATE') {
            this.showError('Please type "DEACTIVATE" exactly as shown to confirm.'); return;
        }
        if (![14, 30].includes(durationDays)) {
            this.showError('Please select a valid deactivation duration.'); return;
        }

        try {
            this.showLoading('confirmDeactivateBtn', 'Verifying...');
            await this.reauthUser(password);

            const db = this.getDB();
            const userId = this.getUserId();
            if (!db || !userId) throw new Error('Database not available');

            const deactivationEnd = Date.now() + durationDays * 86400000;
            this.showLoading('confirmDeactivateBtn', 'Deactivating...');

            await db.ref(`users/${userId}`).update({
                status: 'deactivated',
                deactivationStart: firebase.database.ServerValue.TIMESTAMP,
                deactivationEnd,
                deactivationDuration: durationDays,
                lastActive: firebase.database.ServerValue.TIMESTAMP
            });

            await this.logDeactivation(userId, durationDays);

            this.userData.status = 'deactivated';
            this.userData.deactivationStart = Date.now();
            this.userData.deactivationEnd = deactivationEnd;
            this.userData.deactivationDuration = durationDays;
            localStorage.setItem('currentUser', JSON.stringify(this.userData));

            this.showSuccess(`Account deactivated for ${durationDays} days! You will be logged out in 3 seconds...`);
            setTimeout(() => { window.authDataManager?.logout?.(); }, 3000);
        } catch (error) {
            console.error('Account deactivation error:', error);
            this.showError(this.formatAuthError(error, 'Failed to deactivate account.'));
        } finally {
            this.hideLoading('confirmDeactivateBtn', 'Deactivate Account');
        }
    }

    showDeleteConfirmation() {
        this.hideDeactivateConfirmation();
        this.hideLogoutConfirmation();
        const el = document.getElementById('deleteConfirmation');
        if (el) el.style.display = 'block';
    }

    hideDeleteConfirmation() {
        const el = document.getElementById('deleteConfirmation');
        if (el) el.style.display = 'none';
        const pw = document.getElementById('deletePassword');
        const txt = document.getElementById('deleteConfirmationText');
        const ag = document.getElementById('deleteAgreement');
        if (pw) pw.value = '';
        if (txt) txt.value = '';
        if (ag) ag.checked = false;
    }

    async deleteAccount() {
        const password = document.getElementById('deletePassword').value;
        const confirmationText = document.getElementById('deleteConfirmationText').value;
        const agreement = document.getElementById('deleteAgreement').checked;

        if (!password) { this.showError('Please enter your current password.'); return; }
        if (confirmationText !== 'DELETE MY ACCOUNT') {
            this.showError('Please type "DELETE MY ACCOUNT" exactly as shown to confirm.'); return;
        }
        if (!agreement) {
            this.showError('You must agree to the terms to delete your account.'); return;
        }

        try {
            this.showLoading('confirmDeleteBtn', 'Verifying...');
            const user = await this.reauthUser(password);

            const db = this.getDB();
            const userId = this.getUserId();
            if (!db || !userId) throw new Error('Database not available');

            this.showLoading('confirmDeleteBtn', 'Deleting Account...');

            await this.logDeletion(userId);
            await db.ref(`users/${userId}`).remove();
            await db.ref(`userData/${userId}`).remove();

            // Delete the Firebase Auth account last (this signs the user out)
            await user.delete();

            localStorage.clear();
            sessionStorage.clear();

            this.showSuccess('Account deleted successfully. Redirecting...');
            setTimeout(() => window.location.reload(), 1500);
        } catch (error) {
            console.error('Account deletion error:', error);
            this.showError(this.formatAuthError(error, 'Failed to delete account.'));
            this.hideLoading('confirmDeleteBtn', 'Permanently Delete Account');
        }
    }

    // ========== 10. LOGGING ==========
    async logPasswordChange(userId) {
        try {
            const db = this.getDB();
            if (!db || !userId) return;
            await db.ref(`userActivity/${userId}/password_changes`).push({
                type: 'password_changed',
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                userAgent: navigator.userAgent.substring(0, 100),
                device: this.getDeviceInfo()
            });
        } catch (error) { console.error('Error logging password change:', error); }
    }

    async logDeactivation(userId, durationDays) {
        try {
            const db = this.getDB();
            if (!db || !userId) return;
            await db.ref(`userActivity/${userId}/account_actions`).push({
                type: 'account_deactivated',
                durationDays,
                deactivatedUntil: Date.now() + durationDays * 86400000,
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                userAgent: navigator.userAgent.substring(0, 200),
                ip: await this.getClientIP()
            });
            await db.ref('adminLogs/accountDeactivations').push({
                userId,
                email: this.userData?.email || null,
                durationDays,
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                deactivatedUntil: Date.now() + durationDays * 86400000
            });
        } catch (error) { console.error('Error logging deactivation:', error); }
    }

    async logDeletion(userId) {
        try {
            const db = this.getDB();
            if (!db || !userId) return;
            await db.ref(`userActivity/${userId}/account_actions`).push({
                type: 'account_deleted',
                timestamp: firebase.database.ServerValue.TIMESTAMP,
                userAgent: navigator.userAgent.substring(0, 200),
                ip: await this.getClientIP()
            });
            await db.ref('adminLogs/accountDeletions').push({
                userId,
                email: this.userData?.email || null,
                timestamp: firebase.database.ServerValue.TIMESTAMP
            });
        } catch (error) { console.error('Error logging deletion:', error); }
    }

    // ========== 11. UTILITY METHODS ==========
    extractDbNameFromUrl(url) {
        if (!url) return 'Default';
        try { return new URL(url).hostname.split('.')[0] || 'Database'; }
        catch { return url.substring(0, 20) + '...'; }
    }

    /** Legacy no-op kept so old callers don't break. */
    encodePhone(phone) {
        if (!phone) return '';
        return String(phone).replace(/[^\d+]/g, '').replace(/\./g, ',').replace(/@/g, '-at-');
    }

    // ========== 12. UI HELPERS ==========
    showLoading(buttonId, text) {
        const btn = document.getElementById(buttonId);
        if (btn) { btn.disabled = true; btn.innerHTML = text; }
    }

    hideLoading(buttonId, text) {
        const btn = document.getElementById(buttonId);
        if (btn) { btn.disabled = false; btn.textContent = text; }
    }

    showSuccess(message) {
        const el = document.getElementById('settingsSuccess');
        const msg = document.getElementById('successMessage');
        if (el && msg) {
            msg.textContent = message;
            el.style.display = 'flex';
            setTimeout(() => { el.style.display = 'none'; }, 3000);
        }
    }

    showError(message) {
        const el = document.getElementById('settingsError');
        const msg = document.getElementById('errorMessage');
        if (el && msg) {
            msg.textContent = message;
            el.style.display = 'flex';
            setTimeout(() => { el.style.display = 'none'; }, 5000);
        }
    }

    hideMessages() {
        const s = document.getElementById('settingsSuccess');
        const e = document.getElementById('settingsError');
        if (s) s.style.display = 'none';
        if (e) e.style.display = 'none';
    }

    showTemporaryMessage(message, type = 'info', duration = 3000) {
        let c = document.getElementById('temporaryMessage');
        if (!c) {
            c = document.createElement('div');
            c.id = 'temporaryMessage';
            c.className = 'temporary-message';
            document.body.appendChild(c);
        }
        c.textContent = message;
        c.className = `temporary-message ${type}`;
        c.style.display = 'block';
        setTimeout(() => { c.style.display = 'none'; }, duration);
    }

    // ========== 13. EVENT LISTENERS ==========
    setupSettingsEventListeners() {
        try {
            // Navigation
            document.addEventListener('click', (e) => {
                const navItem = e.target.closest('.settings-nav-item');
                if (navItem) this.showSection(navItem.getAttribute('data-section'));
            });

            const profileForm = document.getElementById('profileForm');
            if (profileForm) {
                profileForm.removeEventListener('submit', this.handleProfileSave);
                profileForm.addEventListener('submit', (e) => this.handleProfileSave(e));
            }

            const passwordForm = document.getElementById('passwordForm');
            if (passwordForm) {
                passwordForm.removeEventListener('submit', this.handlePasswordChange);
                passwordForm.addEventListener('submit', this.handlePasswordChange);
            }

            document.addEventListener('click', (e) => {
                const toggleBtn = e.target.closest('.toggle-password-btn');
                if (toggleBtn) {
                    e.preventDefault(); e.stopPropagation();
                    this.togglePasswordVisibility(toggleBtn.getAttribute('data-target'), toggleBtn);
                }
            });

            const cancelPasswordBtn = document.getElementById('cancelPasswordBtn');
            if (cancelPasswordBtn) cancelPasswordBtn.onclick = () => this.resetPasswordForm();

            // Danger — toggle confirmation panels
            document.querySelectorAll('.danger-option').forEach(option => {
                option.onclick = () => {
                    const action = option.dataset.action;
                    document.querySelectorAll('.danger-confirmation-container').forEach(c => {
                        c.style.display = 'none';
                    });
                    const target = document.getElementById(`${action}Confirmation`);
                    if (target) {
                        target.style.display = 'block';
                        target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }
                };
            });

            // Danger — cancel
            const cancelLogout = document.getElementById('cancelLogoutBtn');
            if (cancelLogout) cancelLogout.onclick = () => {
                document.getElementById('logoutConfirmation').style.display = 'none';
            };
            const cancelDeactivate = document.getElementById('cancelDeactivateBtn');
            if (cancelDeactivate) cancelDeactivate.onclick = () => {
                document.getElementById('deactivateConfirmation').style.display = 'none';
            };
            const cancelDelete = document.getElementById('cancelDeleteBtn');
            if (cancelDelete) cancelDelete.onclick = () => {
                document.getElementById('deleteConfirmation').style.display = 'none';
            };

            // Danger — confirm
            const confirmLogout = document.getElementById('confirmLogoutBtn');
            if (confirmLogout) confirmLogout.onclick = () => this.confirmLogout();
            const confirmDeactivate = document.getElementById('confirmDeactivateBtn');
            if (confirmDeactivate) confirmDeactivate.onclick = () => this.deactivateAccount();
            const confirmDelete = document.getElementById('confirmDeleteBtn');
            if (confirmDelete) confirmDelete.onclick = () => this.deleteAccount();

            // Duration buttons
            document.querySelectorAll('.duration-btn').forEach(btn => {
                btn.onclick = (e) => {
                    e.preventDefault();
                    const days = btn.getAttribute('data-days');
                    if (days) {
                        document.querySelectorAll('.duration-btn').forEach(b => b.classList.remove('active'));
                        btn.classList.add('active');
                        const input = document.getElementById('deactivateDuration');
                        if (input) input.value = days;
                    }
                };
            });
        } catch (error) {
            console.error('Error setting up settings event listeners:', error);
        }
    }

    togglePasswordVisibility(inputId, button) {
        const input = document.getElementById(inputId);
        if (!input) return;
        const icon = button.querySelector('.fas');
        if (input.type === 'password') {
            input.type = 'text';
            if (icon) { icon.classList.remove('fa-eye'); icon.classList.add('fa-eye-slash'); }
        } else {
            input.type = 'password';
            if (icon) { icon.classList.remove('fa-eye-slash'); icon.classList.add('fa-eye'); }
        }
    }

    initializeCustomDropdowns() { /* no-op */ }

    handleLogout() {
        if (window.authDataManager?.logout) window.authDataManager.logout();
        else { localStorage.clear(); location.reload(); }
    }

    checkAccountStatus() {
        if (!this.userData) return false;
        const blocked = ['suspended', 'deactivated', 'pending'];
        if (blocked.includes(this.userData.status)) {
            const messages = {
                suspended: 'Your account is suspended. Please contact support.',
                deactivated: 'Your account is deactivated. Please contact support to reactivate.',
                pending: 'Your account is pending approval.'
            };
            this.showError(messages[this.userData.status] || 'Account is not active.');
            return false;
        }
        return true;
    }

    executeLogout() {
        window.dispatchEvent(new CustomEvent('authLogoutRequest'));
        if (window.authDataManager) window.authDataManager.logout();
        this.userData = null;
    }
}

// Initialize
const settingsModule = new SettingsModule();
window.settingsModule = settingsModule;

window.addEventListener('authReady', () => {
    console.log('Auth ready, initializing settings module');
    settingsModule.initSettings();
});

window.addEventListener('authSuccess', () => {
    console.log('Auth success, updating settings module');
    settingsModule.initSettings();
});