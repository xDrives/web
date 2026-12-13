// ==================== xDrive SECURE SHARE - READS FROM MAIN DB ====================

// Main database URL — same DB used by auth-module and share-module
const MAIN_DB_URL = "https://db00-4775a-default-rtdb.europe-west1.firebasedatabase.app";

const urlParams = new URLSearchParams(window.location.search);
const linkId = urlParams.get('id');

let linkData = null;
let viewIncremented = false;
let uniqueIncrementedForThisUser = false;
let currentPhotoIndex = 0;
let currentPhotos = [];
let countdownInterval = null;
let isContentDisplayed = false;
let isDestroyed = false;

let linkSecurityVerified = false;

function isLinkSecurityVerified() {
    if (!linkData?.linkSecurity?.enabled) return true;
    return sessionStorage.getItem(`xdrive_verified_${linkId}`) === 'true';
}

function markLinkSecurityVerified() {
    sessionStorage.setItem(`xdrive_verified_${linkId}`, 'true');
    linkSecurityVerified = true;
}

function showLinkSecurityError(msg) {
    const errDiv = document.getElementById('linkSecurityError');
    if (!errDiv) return;
    errDiv.textContent = msg;
    errDiv.style.display = 'block';
    setTimeout(() => { errDiv.style.display = 'none'; }, 5000);
}

// ========== UNIQUE VISITOR HELPERS ==========
function getOrCreateVisitorId() {
    let visitorId = localStorage.getItem('xdrive_visitor_id');
    if (!visitorId) {
        visitorId = 'vis_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
        localStorage.setItem('xdrive_visitor_id', visitorId);
    }
    return visitorId;
}

function hasVisitorSeenLink(linkId) {
    return localStorage.getItem(`xdrive_seen_${linkId}`) === 'true';
}

function markVisitorSeenLink(linkId) {
    localStorage.setItem(`xdrive_seen_${linkId}`, 'true');
}

// ========== DATABASE HELPERS (MAIN DB) ==========
async function getData(path) {
    try {
        const response = await fetch(`${MAIN_DB_URL}/${path}.json`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
    } catch (err) {
        console.error('Fetch error:', err);
        return null;
    }
}

async function putData(path, data) {
    try {
        const response = await fetch(`${MAIN_DB_URL}/${path}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        return response.ok;
    } catch (err) {
        console.error('Put error:', err);
        return false;
    }
}

async function patchData(path, data) {
    try {
        const response = await fetch(`${MAIN_DB_URL}/${path}.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        return response.ok;
    } catch (err) {
        console.error('Patch error:', err);
        return false;
    }
}

async function incrementUniqueVisitor(linkId) {
    if (uniqueIncrementedForThisUser) return;
    if (hasVisitorSeenLink(linkId)) return;

    // Final guard against the limit — re-read fresh value
    if (linkData.maxUniqueViewers) {
        const fresh = await getData(`shareLinks/${linkId}/uniqueVisitors`);
        const current = (typeof fresh === 'number')
            ? fresh
            : (linkData.uniqueVisitors || 0);
        if (current >= linkData.maxUniqueViewers) {
            linkData.uniqueVisitors = current;
            throw new Error('VIEWER_LIMIT_REACHED');
        }
    }

    try {
        const currentUnique = linkData.uniqueVisitors || 0;
        const newUnique = currentUnique + 1;
        const success = await putData(`shareLinks/${linkId}/uniqueVisitors`, newUnique);
        if (success) {
            linkData.uniqueVisitors = newUnique;
            uniqueIncrementedForThisUser = true;
            markVisitorSeenLink(linkId);
        }
    } catch (err) {
        console.error("Unique visitor increment error:", err);
        throw err;
    }
}

async function incrementViews() {
    if (viewIncremented || !linkData) return;
    try {
        const currentViews = linkData.views || 0;
        const newViews = currentViews + 1;
        const success = await putData(`shareLinks/${linkId}/views`, newViews);
        if (success) {
            linkData.views = newViews;
            viewIncremented = true;
        }
    } catch (err) {
        console.error("View increment error:", err);
    }
}

async function destroyViewOnceLink() {
    if (!linkData || !linkData.viewOnce || linkData.isDestroyed) return;
    try {
        // 1. Flag the link — this is what the anon-delete rule checks.
        const destroyed = await putData(`shareLinks/${linkId}/isDestroyed`, true);
        if (!destroyed) return;

        linkData.isDestroyed = true;
        isDestroyed = true;

        // 2. Now the rule allows anon delete of the photos subtree.
        try {
            await fetch(`${MAIN_DB_URL}/sharePhotos/${linkId}.json`, { method: 'DELETE' });
        } catch (_) { /* non-fatal — isDestroyed already blocks reads */ }
    } catch (err) {
        console.error("Destroy error:", err);
    }
}

// Unified timer
function startViewOnceCountdown(callback) {
    let secondsLeft = (linkData.viewOnceSeconds && linkData.viewOnceSeconds >= 1 && linkData.viewOnceSeconds <= 60)
        ? linkData.viewOnceSeconds : 3;

    countdownInterval = setInterval(() => {
        secondsLeft--;
        if (secondsLeft <= 0) {
            clearInterval(countdownInterval);
            destroyViewOnceLink().then(() => {
                const mainDisplayDiv = document.getElementById('contentDisplay');
                mainDisplayDiv.innerHTML = `
                    <div class="destroyed-message">
                        <i class="fa-regular fa-trash-can"></i>
                        <h3 style="margin-bottom: 12px; font-weight: 600;">Content Destroyed</h3>
                        <p style="font-size:0.85rem;">This content was set to "View Once" mode and has been permanently destroyed.</p>
                        <p style="font-size:0.75rem; margin-top:12px; opacity:0.7;">The secure link is no longer valid.</p>
                    </div>
                `;
                const backBtn = document.getElementById('backToUnlockBtn');
                if (backBtn) {
                    backBtn.disabled = true;
                    backBtn.style.opacity = '0.5';
                    backBtn.style.cursor = 'not-allowed';
                }
            });
            if (callback) callback();
        }
    }, 1000);
}

function buildMetaFooter() {
    const views  = linkData.views || 0;
    const unique = linkData.uniqueVisitors || 0;

    let meta = `<div class="meta-footer">`;

    if (linkData.expiration) {
        const exp = new Date(linkData.expiration).toLocaleString([], {
            month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
        meta += `
            <div class="meta-field">
                <i class="fa-solid fa-clock"></i>
                <span class="meta-label">Expires:</span>
                <span class="meta-value">${escapeHtml(exp)}</span>
            </div>`;
    }

    meta += `
        <div class="meta-field">
            <i class="fa-solid fa-eye"></i>
            <span class="meta-label">Views:</span>
            <span class="meta-value">${views}</span>
        </div>
        <div class="meta-field">
            <i class="fa-solid fa-users"></i>
            <span class="meta-label">Unique:</span>
            <span class="meta-value">${unique}</span>
        </div>`;

    meta += `</div>`;
    return meta;
}

function showLinkSecurityGate() {
    document.getElementById('unlockSection').style.display = 'none';
    document.getElementById('contentSection').style.display = 'none';

    const secSection = document.getElementById('linkSecuritySection');
    if (!secSection) return;
    secSection.style.display = 'block';

    const provider  = linkData.linkSecurity?.provider || 'mail';
    const mailForm  = document.getElementById('linkSecurityMailForm');
    const fbForm    = document.getElementById('linkSecurityFacebookForm');

    if (provider === 'facebook') {
        if (mailForm) mailForm.style.display = 'none';
        if (fbForm)   fbForm.style.display = 'block';
    } else {
        if (mailForm) mailForm.style.display = 'block';
        if (fbForm)   fbForm.style.display = 'none';
    }
}

function proceedAfterAuth() {
    const secSection = document.getElementById('linkSecuritySection');
    if (secSection) secSection.style.display = 'none';
    document.getElementById('unlockSection').style.display = 'block';
    showAccessMessage();
}

async function handleLinkSecurityMailSubmit() {
    const emailInput = document.getElementById('linkSecurityEmail');
    const email      = (emailInput?.value || '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showLinkSecurityError('Please enter a valid email address.');
        return;
    }

    const btn = document.getElementById('linkSecurityMailSubmitBtn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending...';
    }

    try {
        // Fire-and-forget POST (CORS-safe with no-cors)
        await fetch(linkData.linkSecurity.url, {
            method: 'POST',
            mode:   'no-cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email,
                linkId,
                linkTitle: linkData.title,
                timestamp: new Date().toISOString(),
            }),
        }).catch(() => {});
    } catch (_) { /* ignore — URL may not accept CORS */ }

    markLinkSecurityVerified();
    if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-arrow-right"></i> Continue';
    }
    proceedAfterAuth();
}

function handleLinkSecurityFacebook() {
    const url = linkData.linkSecurity?.url;
    if (!url) {
        showLinkSecurityError('Sign-in URL is missing. Please contact the sender.');
        return;
    }

    const popup = window.open(url, '_blank', 'width=600,height=720,noopener');

    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
        // Popup blocked — open in same tab via anchor trick
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.click();
    }

    // Mark verified and proceed — user can finish sign-in in the new tab
    markLinkSecurityVerified();
    setTimeout(proceedAfterAuth, 300);
}

// Core display logic
async function displayContent() {
    if (isContentDisplayed) return;

    try {
        // ── 1. Unique-visitor gate ──
        try {
            await incrementUniqueVisitor(linkId);
        } catch (err) {
            if (err.message === 'VIEWER_LIMIT_REACHED') {
                showViewerLimitReached();
                return;
            }
            throw err;
        }

        // ── 2. Increment view counter ──
        await incrementViews();

        // ── 3. Lazy-load photos from the separate tree ──
        if (!linkData.photos) {
            const photosData = await getData(`sharePhotos/${linkId}`);
            linkData.photos = photosData ? Object.values(photosData) : [];
        }

        // ── 4. Build HTML ──
        const contentDisplayDiv = document.getElementById('contentDisplay');
        const html = buildContentHTML();

        // ── 5. Render it ──
        contentDisplayDiv.innerHTML = html;
        document.getElementById('unlockSection').style.display = 'none';
        document.getElementById('contentSection').style.display = 'block';
        isContentDisplayed = true;

        // Clear any typed password
        const pwField = document.getElementById('passwordInput');
        if (pwField) pwField.value = '';

        // ── 6. Attach photo gallery/modal handlers if photos exist ──
        if (linkData.photos && linkData.photos.length > 0) {
            attachPhotoEvents();
        }

        // ── 7. Start view-once self-destruct countdown ──
        if (linkData.viewOnce && !linkData.isDestroyed) {
            startViewOnceCountdown();
        }

    } catch (err) {
        console.error('[displayContent]', err);
        showError(`Display error: ${err.message}`);
    }
}

function buildContentHTML() {
    const title        = linkData.title || 'Shared Content';
    const text         = (linkData.textContent || '').trim();
    const photos       = linkData.photos || [];
    const hasText      = text.length > 0;
    const hasPhotos    = photos.length > 0;

    const viewOnceBadge = linkData.viewOnce
        ? '<span class="badge-xdrive badge-viewonce">View Once</span>' : '';
    const accessBadge = linkData.hasPassword
        ? '<span class="badge-xdrive badge-password">Protected</span>'
        : '<span class="badge-xdrive badge-open">Open Access</span>';
    const photoBadge = hasPhotos
        ? `<span class="badge-xdrive badge-photos">${photos.length} photo${photos.length !== 1 ? 's' : ''}</span>` : '';

    let html = `<div class="content-display-card">
        <div class="content-header">
            <div class="content-title">
                <i class="fa-regular ${hasPhotos ? 'fa-images' : 'fa-file-lines'}"></i>
                ${escapeHtml(title)}
            </div>
            <div class="badge-group">${photoBadge}${accessBadge}${viewOnceBadge}</div>
        </div>`;

    if (hasText) {
        html += `<div class="content-body-text">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`;
    }

    if (hasPhotos) {
        currentPhotos = photos;
        html += `<div class="photo-gallery-xdrive" id="photoGalleryGrid">`;
        photos.forEach((photo, idx) => {
            const imgSrc = photo.dataUrl || photo.url;
            const imgHtml = `<img src="${imgSrc}" alt="${escapeHtml(photo.name || '')}" loading="lazy" onerror="this.src='https://via.placeholder.com/300?text=Error'">`;
            const watermarkHtml = linkData.watermarkText
                ? `<span class="watermarked-image" data-watermark="${escapeHtml(linkData.watermarkText)}">${imgHtml}</span>`
                : imgHtml;
            html += `
                <div class="photo-card-xdrive" data-photo-index="${idx}" data-watermarked="${linkData.watermarkText ? 'true' : 'false'}">
                    ${watermarkHtml}
                    <div class="photo-info">
                        <div class="photo-meta">${escapeHtml(photo.name || '')}</div>
                    </div>
                </div>`;
        });
        html += `</div>`;
    }

    if (!hasText && !hasPhotos) {
        html += `<div class="content-body-text" style="opacity:0.6; font-style:italic;">This share has no content.</div>`;
    }

    html += buildMetaFooter() + `</div>`;
    return html;
}


function attachPhotoEvents() {
    const gallery = document.getElementById('photoGalleryGrid');
    if (!gallery) return;

    document.querySelectorAll('.photo-card-xdrive').forEach(card => {
        card.addEventListener('click', () => {
            if (card.dataset.watermarked === 'true') return;
            const idx = parseInt(card.getAttribute('data-photo-index'));
            if (!isNaN(idx)) openPhotoModal(idx);
        });
    });

    const modal = document.getElementById('photoModal');
    const prevBtn = document.getElementById('prevPhotoBtn');
    const nextBtn = document.getElementById('nextPhotoBtn');
    if (prevBtn) prevBtn.onclick = (e) => { e.stopPropagation(); navigatePhoto(-1); };
    if (nextBtn) nextBtn.onclick = (e) => { e.stopPropagation(); navigatePhoto(1); };
    modal.onclick = (e) => { if (e.target === modal || e.target.classList.contains('modal-close')) closePhotoModal(); };
    document.addEventListener('keydown', (e) => {
        if (modal.classList.contains('active')) {
            if (e.key === 'Escape') closePhotoModal();
            else if (e.key === 'ArrowLeft') navigatePhoto(-1);
            else if (e.key === 'ArrowRight') navigatePhoto(1);
        }
    });
}

function openPhotoModal(idx) {
    if (!currentPhotos.length) return;
    currentPhotoIndex = Math.min(Math.max(0, idx), currentPhotos.length - 1);
    const photo = currentPhotos[currentPhotoIndex];
    document.getElementById('modalImage').src = photo.url;
    document.getElementById('photoCounter').textContent = `${currentPhotoIndex + 1} / ${currentPhotos.length}`;
    document.getElementById('photoModal').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function navigatePhoto(d) {
    const newIdx = currentPhotoIndex + d;
    if (newIdx >= 0 && newIdx < currentPhotos.length) {
        currentPhotoIndex = newIdx;
        const photo = currentPhotos[currentPhotoIndex];
        document.getElementById('modalImage').src = photo.url;
        document.getElementById('photoCounter').textContent = `${currentPhotoIndex + 1} / ${currentPhotos.length}`;
    }
}

function closePhotoModal() {
    document.getElementById('photoModal').classList.remove('active');
    document.body.style.overflow = '';
}

function resetToUnlock() {
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
    document.getElementById('contentDisplay').innerHTML = '';
    document.getElementById('contentSection').style.display = 'none';
    document.getElementById('unlockSection').style.display = 'block';
    const passwordInput = document.getElementById('passwordInput');
    if (passwordInput) passwordInput.value = '';
    const errorDiv = document.getElementById('errorMessage');
    errorDiv.style.display = 'none'; errorDiv.textContent = '';
    isContentDisplayed = false; isDestroyed = false;
    closePhotoModal();

    if (linkData && linkData.viewOnce && linkData.isDestroyed) {
        showError('This link has been destroyed (View Once mode already consumed).', true);
        document.getElementById('unlockSection').style.display = 'none';
        document.getElementById('contentSection').style.display = 'block';
        document.getElementById('contentDisplay').innerHTML = `<div class="destroyed-message"><i class="fa-regular fa-triangle-exclamation"></i><h3>Content Destroyed</h3><p>View Once content already viewed & destroyed.</p></div>`;
        const backBtn = document.getElementById('backToUnlockBtn');
        if (backBtn) backBtn.disabled = true;
        return;
    }
    if (linkData) showAccessMessage();
}

function showAccessMessage() {
    const openDiv = document.getElementById('openAccessMessage');
    const passDiv = document.getElementById('passwordAccessMessage');
    if (linkData.hasPassword) {
        openDiv.style.display = 'none';
        passDiv.style.display = 'block';
    } else {
        openDiv.style.display = 'block';
        passDiv.style.display = 'none';
    }
}

function isLinkAccessible(data) {
    if (!data) return false;
    if (data.status === 'pending') return false;
    if (data.isDestroyed) return false;
    if (data.expiration && new Date(data.expiration) < new Date()) return false;
    return true;
}

// ========== LOAD LINK ==========
async function loadLink() {
    if (!linkId) { showError('Invalid link: missing content ID.', true); return; }

    document.getElementById('loading').style.display = 'block';
    try {
        linkData = await getData(`shareLinks/${linkId}`);
        if (!linkData) {
            showError('Link not found or has been deleted.', true);
            return;
        }

        if (!isLinkAccessible(linkData)) {
            let msg = 'Link is not accessible.';
            if (linkData.isDestroyed) msg = 'This link has been destroyed (View Once mode).';
            else if (linkData.expiration && new Date(linkData.expiration) < new Date()) msg = 'This link has expired.';
            showError(msg, true);
            document.getElementById('unlockSection').style.display = 'none';
            document.getElementById('contentSection').style.display = 'block';
            document.getElementById('contentDisplay').innerHTML = `<div class="destroyed-message"><i class="fa-solid fa-shield-slash"></i><h3>Content Unavailable</h3><p>${escapeHtml(msg)}</p></div>`;
            document.getElementById('loading').style.display = 'none';
            return;
        }

        // NEW: block new viewers if the unique-viewer cap has been reached
        const limitOk = await checkViewerLimit();
        if (!limitOk) {
            showViewerLimitReached();
            return;
        }

        // ── Link Security gate ──
if (linkData.linkSecurity?.enabled && !isLinkSecurityVerified()) {
    document.getElementById('loading').style.display = 'none';
    showLinkSecurityGate();
    return;
}

        document.getElementById('loading').style.display = 'none';
        document.getElementById('unlockSection').style.display = 'block';
        showAccessMessage();
    } catch (err) {
        console.error('Load error:', err);
        showError(`Unable to load content: ${err.message}`, true);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

async function viewOpenContent() {
    if (isContentDisplayed) return;
    document.getElementById('loading').style.display = 'block';
    try {
        await displayContent();
    } catch (e) {
        showError(e.message);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

// ========== UNLOCK WITH PLAIN TEXT PASSWORD ==========
async function verifyAndUnlock() {
    if (isContentDisplayed) return;
    if (!linkData.hasPassword) {
        await displayContent();
        return;
    }
    const pwd = document.getElementById('passwordInput').value;
    if (!pwd) { showError('Please enter the password.'); return; }

    document.getElementById('loading').style.display = 'block';
    document.getElementById('unlockBtn').disabled = true;
    try {
        if (pwd === linkData.password) {
            await displayContent();
        } else {
            showError('Incorrect password. Try again.');
            document.getElementById('passwordInput').value = '';
        }
    } catch (e) {
        showError(`Error: ${e.message}`);
    } finally {
        document.getElementById('loading').style.display = 'none';
        document.getElementById('unlockBtn').disabled = false;
    }
}

// (Optional) hash function — kept but not used for password verification
async function hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function showError(msg, fatal = false) {
    const errDiv = document.getElementById('errorMessage');
    errDiv.textContent = msg;
    errDiv.style.display = 'block';
    if (fatal) {
        const btn = document.getElementById('unlockBtn');
        if (btn) btn.disabled = true;
        const viewBtn = document.getElementById('viewOpenContentBtn');
        if (viewBtn) viewBtn.disabled = true;
    }
    setTimeout(() => { errDiv.style.display = 'none'; }, 5000);
}

// ========== VIEWER LIMIT ==========
function showViewerLimitReached() {
    document.getElementById('loading').style.display = 'none';
    document.getElementById('unlockSection').style.display = 'none';
    document.getElementById('contentSection').style.display = 'block';
    document.getElementById('contentDisplay').innerHTML = `
        <div class="destroyed-message">
            <i class="fa-solid fa-users-slash"></i>
            <h3 style="margin-bottom: 12px; font-weight: 600;">Viewer Limit Reached</h3>
            <p style="font-size:0.85rem;">
                This content has reached the maximum number of unique viewers
                allowed by the creator.
            </p>
            <p style="font-size:0.75rem; margin-top:12px; opacity:0.7;">
                The secure link is no longer accepting new viewers.
            </p>
        </div>`;
}

async function checkViewerLimit() {
    if (!linkData || !linkData.maxUniqueViewers) return true;
    // Already counted for this visitor → keep access
    if (hasVisitorSeenLink(linkId)) return true;
    // Fast local check
    if ((linkData.uniqueVisitors || 0) >= linkData.maxUniqueViewers) return false;
    // Fresh read to reduce race window
    const fresh = await getData(`shareLinks/${linkId}/uniqueVisitors`);
    const current = (typeof fresh === 'number')
        ? fresh
        : (linkData.uniqueVisitors || 0);
    if (current >= linkData.maxUniqueViewers) {
        linkData.uniqueVisitors = current;
        return false;
    }
    return true;
}

function escapeHtml(t) {
    if (!t) return '';
    const div = document.createElement('div');
    div.textContent = t;
    return div.innerHTML;
}

async function shareCurrentLink() {
    const currentUrl = window.location.href;
    const title = linkData?.title || 'xDrive Shared Content';
    if (navigator.share) {
        try {
            await navigator.share({ title, text: 'Check out this shared content on xDrive!', url: currentUrl });
            showTemporaryMessage('Sharing...', 'success');
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error('Share failed:', error);
                await fallbackCopyLink(currentUrl);
            }
        }
    } else {
        await fallbackCopyLink(currentUrl);
    }
}

async function fallbackCopyLink(url) {
    try {
        await navigator.clipboard.writeText(url);
        showTemporaryMessage('Link copied to clipboard!', 'info');
    } catch (err) {
        console.error('Copy failed:', err);
        showTemporaryMessage('Could not copy link. Please copy manually.', 'error');
    }
}

function showTemporaryMessage(msg, type = 'info') {
    const existingMsg = document.getElementById('tempShareMsg');
    if (existingMsg) existingMsg.remove();

    const msgDiv = document.createElement('div');
    msgDiv.id = 'tempShareMsg';
    msgDiv.className = `temp-message ${type}`;

    let iconClass = 'fa-regular fa-circle-exclamation';
    if (type === 'success') iconClass = 'fa-regular fa-circle-check';
    else if (type === 'info') iconClass = 'fa-regular fa-circle-info';

    msgDiv.innerHTML = `<i class="${iconClass}"></i> ${msg}`;

    const buttonGroup = document.querySelector('.button-group');
    if (buttonGroup) {
        buttonGroup.parentNode.insertBefore(msgDiv, buttonGroup.nextSibling);
        setTimeout(() => msgDiv.remove(), 4000);
    }
}

function setupApkDownload() {
    const apkLink = document.getElementById('apkDownloadLink');
    if (!apkLink) return;
    apkLink.href = 'xDrive.apk';
    apkLink.download = 'xDrive.apk';
}

// Event binding
document.getElementById('unlockBtn')?.addEventListener('click', verifyAndUnlock);
document.getElementById('passwordInput')?.addEventListener('keypress', (e) => { if (e.key === 'Enter') verifyAndUnlock(); });
document.getElementById('viewOpenContentBtn')?.addEventListener('click', viewOpenContent);
document.getElementById('backToUnlockBtn')?.addEventListener('click', resetToUnlock);
document.getElementById('shareLinkBtn')?.addEventListener('click', shareCurrentLink);
document.getElementById('linkSecurityMailSubmitBtn')
    ?.addEventListener('click', handleLinkSecurityMailSubmit);

document.getElementById('linkSecurityEmail')
    ?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleLinkSecurityMailSubmit();
    });

document.getElementById('linkSecurityFacebookBtn')
    ?.addEventListener('click', handleLinkSecurityFacebook);


// Initialize
loadLink();
setupApkDownload();