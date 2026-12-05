// Notes Module — Reusable Notes System with Firebase Primary + IndexedDB Cache
class NotesModule {
    constructor() {
        this.storageKey = 'notes-module-data';
        this.dbName = 'NotesDB';
        this.dbVersion = 2;
        this.db = null;
        this.notes = [];
        this.currentTags = [];
        this.editingNoteId = null;
        this.currentZoom = 1;
        this.currentViewNoteId = null;
        this.pendingDeleteId = null;
        this.autoSaveTimer = null;
        this.statusTimer = null;
        this.zoomNotificationTimer = null;

        this.syncInProgress = false;
        this.lastSyncTime = null;
        this.isInitialized = false;
        this.pendingOperations = new Map();
        this.firebaseListeners = {};

        this.init();
    }

    /* ==================== INIT ==================== */
    async init() {
        console.log('Notes Module initializing');
        await this.initIndexedDB();
        await this.loadFromIndexedDB();
        await this.initFirebaseSync();
        this.isInitialized = true;
    }

    async initIndexedDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            request.onerror = (e) => { console.error('IndexedDB error:', e.target.error); reject(e.target.error); };
            request.onsuccess = (e) => { this.db = e.target.result; resolve(); };
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('notes')) {
                    const s = db.createObjectStore('notes', { keyPath: 'id' });
                    s.createIndex('lastUpdated', 'lastUpdated', { unique: false });
                    s.createIndex('isArchived', 'isArchived', { unique: false });
                    s.createIndex('isPinned', 'isPinned', { unique: false });
                    s.createIndex('lastModified', 'lastModified', { unique: false });
                }
                if (!db.objectStoreNames.contains('syncMetadata')) {
                    db.createObjectStore('syncMetadata', { keyPath: 'key' });
                }
            };
        });
    }

    async initFirebaseSync() {
        if (!window.authModule || !window.authModule.isLoggedIn()) return;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser.phone);
            if (!encodedPhone) return;
            const notesRef = homeDb.db.ref(`userData/${encodedPhone}/notesModuleData/notes`);
            this.setupFirebaseListener('notes', notesRef);
            await this.loadFromFirebase();
        } catch (err) {
            console.error('Error initializing Firebase sync:', err);
        }
    }

    async loadFromIndexedDB() {
        try {
            const cached = await this.getAllFromIndexedDB('notes');
            this.notes = cached && cached.length ? cached : [];
            this.updateNotesDisplay();
        } catch (err) {
            console.error('Error loading from IndexedDB:', err);
            this.notes = [];
            this.updateNotesDisplay();
        }
    }

    async loadFromFirebase() {
        if (!window.authModule || !window.authModule.isLoggedIn()) return false;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return false;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser.phone);
            if (!encodedPhone) return false;

            const ref = homeDb.db.ref(`userData/${encodedPhone}/notesModuleData/notes`);
            const snap = await ref.once('value');
            const data = snap.val();

            if (data) {
                const firebaseNotes = Object.values(data).map(n => ({
                    ...n,
                    isPinned: n.isPinned || false,
                    isArchived: n.isArchived || false,
                    tags: n.tags || [],
                    lastUpdated: n.lastUpdated || new Date().toISOString(),
                    createdDate: n.createdDate || new Date().toISOString(),
                    lastModified: n.lastModified || Date.now()
                }));
                if (this.hasNotesDataChanged(firebaseNotes, this.notes)) {
                    this.notes = firebaseNotes;
                    await this.saveAllToIndexedDB('notes', firebaseNotes);
                    this.updateNotesDisplay();
                }
            } else {
                await this.uploadLocalNotesToFirebase();
            }
            return true;
        } catch (err) {
            console.error('Error loading notes from Firebase:', err);
            return false;
        }
    }

    setupFirebaseListener(type, ref) {
        if (this.firebaseListeners[type]) {
            const l = this.firebaseListeners[type];
            if (l.added) ref.off('child_added', l.added);
            if (l.changed) ref.off('child_changed', l.changed);
            if (l.removed) ref.off('child_removed', l.removed);
        }
        const listeners = {
            added:   (snap) => snap.val() && this.handleFirebaseAdd(type, snap.val()),
            changed: (snap) => snap.val() && this.handleFirebaseUpdate(type, snap.val()),
            removed: (snap) => this.handleFirebaseDelete(type, parseInt(snap.key))
        };
        ref.on('child_added',   listeners.added);
        ref.on('child_changed', listeners.changed);
        ref.on('child_removed', listeners.removed);
        this.firebaseListeners[type] = listeners;
    }

    hasNotesDataChanged(a, b) {
        if (a.length !== b.length) return true;
        const sa = [...a].sort((x, y) => x.id - y.id);
        const sb = [...b].sort((x, y) => x.id - y.id);
        for (let i = 0; i < sa.length; i++) {
            if (sa[i].id !== sb[i].id) return true;
            if (sa[i].title !== sb[i].title) return true;
            if (sa[i].content !== sb[i].content) return true;
            if (sa[i].isPinned !== sb[i].isPinned) return true;
            if (sa[i].isArchived !== sb[i].isArchived) return true;
            if (JSON.stringify(sa[i].tags) !== JSON.stringify(sb[i].tags)) return true;
        }
        return false;
    }

    async uploadLocalNotesToFirebase() {
        if (!window.authModule || !window.authModule.isLoggedIn()) return;
        for (const note of this.notes) await this.saveNoteToFirebase(note);
    }

    /* ==================== DB OPS ==================== */
    async saveToIndexedDB(storeName, item) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('DB not initialized'));
            const tx = this.db.transaction([storeName], 'readwrite');
            tx.objectStore(storeName).put(item).onsuccess = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    }

    async saveAllToIndexedDB(storeName, items) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('DB not initialized'));
            const tx = this.db.transaction([storeName], 'readwrite');
            const store = tx.objectStore(storeName);
            items.forEach(i => store.put(i));
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    }

    async deleteFromIndexedDB(storeName, id) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('DB not initialized'));
            const tx = this.db.transaction([storeName], 'readwrite');
            tx.objectStore(storeName).delete(id).onsuccess = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    }

    async getFromIndexedDB(storeName, id) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('DB not initialized'));
            const req = this.db.transaction([storeName], 'readonly').objectStore(storeName).get(id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = (e) => reject(e.target.error);
        });
    }

    async getAllFromIndexedDB(storeName) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('DB not initialized'));
            const req = this.db.transaction([storeName], 'readonly').objectStore(storeName).getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = (e) => reject(e.target.error);
        });
    }

    async saveData() {
        await this.saveAllToIndexedDB('notes', this.notes);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            for (const note of this.notes) await this.saveNoteToFirebase(note);
        }
    }

    /* ==================== FIREBASE SYNC HANDLERS ==================== */
    async handleFirebaseAdd(type, data) {
        if (this.pendingOperations.has(`${type}:${data.id}`)) {
            this.pendingOperations.delete(`${type}:${data.id}`);
            return;
        }
        if (type !== 'notes') return;
        if (!this.notes.find(n => n.id === data.id)) {
            this.notes.push(data);
            await this.saveToIndexedDB('notes', data);
            this.updateNotesDisplay();
        }
    }

    async handleFirebaseUpdate(type, data) {
        if (this.pendingOperations.has(`${type}:${data.id}`)) {
            this.pendingOperations.delete(`${type}:${data.id}`);
            return;
        }
        if (type !== 'notes') return;
        const idx = this.notes.findIndex(n => n.id === data.id);
        if (idx !== -1) {
            this.notes[idx] = data;
            await this.saveToIndexedDB('notes', data);
            this.updateNotesDisplay();
        }
    }

    async handleFirebaseDelete(type, id) {
        if (this.pendingOperations.has(`${type}:${id}`)) {
            this.pendingOperations.delete(`${type}:${id}`);
            return;
        }
        if (type !== 'notes') return;
        this.notes = this.notes.filter(n => n.id !== id);
        await this.deleteFromIndexedDB('notes', id);
        this.updateNotesDisplay();
    }

    async saveNoteToFirebase(note) {
        if (!window.authModule || !window.authModule.isLoggedIn()) return false;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return false;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser.phone);
            if (!encodedPhone) return false;

            this.pendingOperations.set(`notes:${note.id}`, true);
            await homeDb.db.ref(`userData/${encodedPhone}/notesModuleData/notes/${note.id}`).set(note);

            const idx = this.notes.findIndex(n => n.id === note.id);
            if (idx !== -1) this.notes[idx] = note; else this.notes.push(note);
            await this.saveToIndexedDB('notes', note);
            setTimeout(() => this.pendingOperations.delete(`notes:${note.id}`), 500);
            return true;
        } catch (err) {
            console.error('Error saving note to Firebase:', err);
            this.showNotification('Error saving note to cloud', 'error');
            return false;
        }
    }

    async deleteNoteFromFirebase(noteId) {
        if (!window.authModule || !window.authModule.isLoggedIn()) return false;
        try {
            const homeDb = window.authModule.getHomeDatabaseInstance();
            if (!homeDb || !homeDb.db) return false;
            const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser.phone);
            if (!encodedPhone) return false;

            this.pendingOperations.set(`notes:${noteId}`, true);
            await homeDb.db.ref(`userData/${encodedPhone}/notesModuleData/notes/${noteId}`).remove();

            this.notes = this.notes.filter(n => n.id !== noteId);
            await this.deleteFromIndexedDB('notes', noteId);
            setTimeout(() => this.pendingOperations.delete(`notes:${noteId}`), 500);
            return true;
        } catch (err) {
            console.error('Error deleting note from Firebase:', err);
            this.showNotification('Error deleting note from cloud', 'error');
            return false;
        }
    }

    /* ==================== CORE OPERATIONS ==================== */
    async addNote(noteData) {
        const now = new Date().toISOString();
        const maxId = this.notes.length > 0 ? Math.max(...this.notes.map(n => n.id)) : 0;
        const newNote = {
            id: maxId + 1,
            isPinned: false,
            isArchived: false,
            lastUpdated: now,
            createdDate: now,
            lastModified: Date.now(),
            ...noteData
        };
        this.notes.push(newNote);
        await this.saveToIndexedDB('notes', newNote);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            await this.saveNoteToFirebase(newNote);
        }
        this.updateNotesDisplay();
        this.showNotification('Note created');
    }

    async updateNote(noteId, noteData) {
        const idx = this.notes.findIndex(n => n.id === noteId);
        if (idx === -1) return;
        this.notes[idx] = {
            ...this.notes[idx],
            ...noteData,
            lastUpdated: new Date().toISOString(),
            lastModified: Date.now()
        };
        const updated = this.notes[idx];
        await this.saveToIndexedDB('notes', updated);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            await this.saveNoteToFirebase(updated);
        }
        this.updateNotesDisplay();
        this.showNotification('Note updated');
    }

    async deleteNote(noteId) {
        this.notes = this.notes.filter(n => n.id !== noteId);
        await this.deleteFromIndexedDB('notes', noteId);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            await this.deleteNoteFromFirebase(noteId);
        }
        this.updateNotesDisplay();
        if (this.currentViewNoteId === noteId) this.closeNoteViewModal();
        this.showNotification('Note deleted');
    }

    async togglePin(noteId) {
        const note = this.notes.find(n => n.id === noteId);
        if (!note) return;
        note.isPinned = !note.isPinned;
        note.lastUpdated = new Date().toISOString();
        note.lastModified = Date.now();
        await this.saveToIndexedDB('notes', note);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            await this.saveNoteToFirebase(note);
        }
        this.updateNotesDisplay();
    }

    async archiveNote(noteId) {
        const note = this.notes.find(n => n.id === noteId);
        if (!note) return;
        note.isArchived = true;
        note.isPinned = false;
        note.lastUpdated = new Date().toISOString();
        note.lastModified = Date.now();
        await this.saveToIndexedDB('notes', note);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            await this.saveNoteToFirebase(note);
        }
        this.updateNotesDisplay();
        this.showNotification('Note archived');
    }

    async restoreNote(noteId) {
        const note = this.notes.find(n => n.id === noteId);
        if (!note) return;
        note.isArchived = false;
        note.lastUpdated = new Date().toISOString();
        note.lastModified = Date.now();
        await this.saveToIndexedDB('notes', note);
        if (window.authModule && window.authModule.isLoggedIn() && navigator.onLine) {
            await this.saveNoteToFirebase(note);
        }
        this.updateNotesDisplay();
        this.showNotification('Note restored');
    }

    getActiveNotes() { return this.notes.filter(n => !n.isArchived); }
    getNotes() { return this.notes; }

    /* ==================== EDITOR ==================== */
    initializeEditor() {
        const titleInput = document.getElementById('noteTitle');
        if (titleInput) {
            titleInput.addEventListener('input', () => this.updateTitleCounter());
            this.updateTitleCounter();
        }

        document.querySelectorAll('.note-toolbar-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const cmd = btn.dataset.command;
                const val = btn.dataset.value;
                if (cmd) document.execCommand(cmd, false, val);
                setTimeout(() => this.updateCharacterCount(), 10);
            });
        });

        const contentEditable = document.getElementById('noteContent');
        if (contentEditable) {
            this.updateCharacterCount();
            contentEditable.innerHTML = '';
            contentEditable.addEventListener('input', () => this.updateCharacterCount());
            contentEditable.addEventListener('keyup', () => this.updateUndoRedoState());
            contentEditable.addEventListener('focus', () => this.updateCharacterCount());
            contentEditable.addEventListener('blur', () => this.updateCharacterCount());
        }

        const editor = document.getElementById('noteContent');
        document.querySelectorAll('[data-move]').forEach(btn => {
            btn.addEventListener('click', () => {
                editor.focus();
                this.moveCursor(btn.dataset.move);
            });
        });

        document.querySelectorAll('[data-clip]').forEach(btn => {
            btn.addEventListener('click', async () => {
                editor.focus();
                const action = btn.dataset.clip;
                if (action === 'import') this.importTextFile();
                if (action === 'copy') this.copySelection();
                if (action === 'cut') this.cutSelection();
                if (action === 'paste') await this.pasteFromClipboard();
                if (action === 'clear') this.clearEditor();
            });
        });

        document.addEventListener('keydown', (e) => {
            const modal = document.getElementById('noteViewModal');
            if (modal && modal.style.display === 'flex') {
                if (e.ctrlKey || e.metaKey) {
                    if (e.key === '+' || e.key === '=') { e.preventDefault(); this.zoomIn(); }
                    else if (e.key === '-' || e.key === '_') { e.preventDefault(); this.zoomOut(); }
                    else if (e.key === '0') { e.preventDefault(); this.resetZoom(); }
                }
            }
        });

        this.startAutoSave();
        this.restoreDraft();
    }

    updateUndoRedoState() {
        const undo = document.querySelector('[data-command="undo"]');
        const redo = document.querySelector('[data-command="redo"]');
        if (undo) undo.disabled = !document.queryCommandEnabled('undo');
        if (redo) redo.disabled = !document.queryCommandEnabled('redo');
    }

    async handleNoteSubmit(e) {
        e.preventDefault();
        const title = document.getElementById('noteTitle').value;
        const content = document.getElementById('noteContent').innerHTML;

        if (!title.trim()) { this.showNotification('Please enter a note title', 'error'); return; }
        if (!content.trim()) { this.showNotification('Please enter note content', 'error'); return; }

        const noteData = {
            title: title.trim(),
            content,
            tags: [...this.currentTags],
            lastUpdated: new Date().toISOString()
        };

        if (this.editingNoteId) {
            await this.updateNote(this.editingNoteId, noteData);
        } else {
            await this.addNote(noteData);
        }
        this.clearEditor();
    }

    editNote(noteId) {
        const note = this.notes.find(n => n.id === noteId);
        if (!note) return;
        this.editingNoteId = noteId;

        document.getElementById('noteId').value = note.id;
        document.getElementById('noteTitle').value = note.title;
        const content = document.getElementById('noteContent');
        content.innerHTML = note.content || '';
        this.currentTags = [...(note.tags || [])];
        this.renderTags();
        this.restoreDraft();

        document.getElementById('noteEditorTitle').textContent = 'Edit Note';
        document.getElementById('saveNoteBtn').innerHTML = '<i class="fas fa-save"></i> Update';
        document.getElementById('cancelEditBtn').style.display = 'inline-flex';

        this.updateCharacterCount();
        this.updateTitleCounter();
        document.getElementById('noteTitle').focus();
    }

    clearEditor() {
        this.clearDraft();
        document.getElementById('noteForm').reset();
        const content = document.getElementById('noteContent');
        if (content) content.innerHTML = '';
        this.currentTags = [];
        this.renderTags();
        this.editingNoteId = null;

        document.getElementById('noteEditorTitle').textContent = 'Create New Note';
        document.getElementById('saveNoteBtn').innerHTML = '<i class="fas fa-save"></i> Save Note';
        document.getElementById('cancelEditBtn').style.display = 'none';
        document.getElementById('noteId').value = '';

        this.updateCharacterCount();
        this.updateTitleCounter();
        document.getElementById('noteTitle').focus();
    }

    cancelEdit() { this.clearEditor(); }

    updateCharacterCount() {
        const content = document.getElementById('noteContent');
        const charEl = document.getElementById('charCountValue');
        const wordEl = document.getElementById('wordCountValue');
        const statusEl = document.getElementById('contentStatus');
        if (!content || !charEl || !wordEl) return;

        const text = content.textContent || '';
        const charCount = text.trim().length;
        const wordCount = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
        charEl.textContent = charCount;
        wordEl.textContent = wordCount;

        let status = 'Ready', cls = '';
        if (charCount === 0) status = 'Empty';
        else if (charCount < 50) { status = 'Very Short'; cls = 'warning'; }
        else if (charCount < 200) status = 'Short';
        else if (charCount < 1000) status = 'Good';
        else if (charCount < 2000) status = 'Long';
        else { status = 'Very Long'; cls = 'warning'; }
        if (charCount > 5000) { status = 'Too Long'; cls = 'danger'; }

        if (statusEl) statusEl.textContent = status;
    }

    updateTitleCounter() {
        const input = document.getElementById('noteTitle');
        const counter = document.getElementById('noteTitleCounter');
        if (!input || !counter) return;
        const len = input.value.length;
        const max = parseInt(input.getAttribute('maxlength')) || 32;
        counter.textContent = `${len}/${max}`;
        counter.className = 'note-title-counter';
        if (len === 0) counter.style.display = 'none';
        else {
            counter.style.display = 'block';
            if (len > max * 0.6) counter.classList.add('warning');
            if (len > max * 0.8) counter.classList.add('danger');
        }
    }

    /* ==================== DRAFTS / AUTO-SAVE ==================== */
    startAutoSave() {
        this.autoSaveTimer = setInterval(() => this.saveDraft(), 2000);
    }

    saveDraft() {
        const t = document.getElementById('noteTitle');
        const c = document.getElementById('noteContent');
        if (!t || !c) return;
        if (!t.value.trim() && !c.innerHTML.trim()) return;
        const draft = { title: t.value, content: c.innerHTML, tags: this.currentTags, time: Date.now() };
        const key = this.editingNoteId ? `note_draft_edit_${this.editingNoteId}` : 'note_draft_new';
        localStorage.setItem(key, JSON.stringify(draft));
        const s = document.getElementById('contentStatus');
        if (s) s.textContent = 'Saved';
    }

    restoreDraft() {
        const t = document.getElementById('noteTitle');
        const c = document.getElementById('noteContent');
        if (!t || !c) return;
        const key = this.editingNoteId ? `note_draft_edit_${this.editingNoteId}` : 'note_draft_new';
        const saved = localStorage.getItem(key);
        if (!saved) return;
        try {
            const d = JSON.parse(saved);
            t.value = d.title || '';
            c.innerHTML = d.content || '';
            this.currentTags = d.tags || [];
            this.renderTags();
            this.updateCharacterCount();
        } catch {}
    }

    clearDraft() {
        localStorage.removeItem('note_draft_new');
        if (this.editingNoteId) localStorage.removeItem(`note_draft_edit_${this.editingNoteId}`);
    }

    /* ==================== TAGS ==================== */
    addTag() {
        const input = document.getElementById('noteTagInput');
        const val = input.value.trim();
        if (val && !this.currentTags.includes(val)) {
            if (this.currentTags.length >= 3) {
                this.showNotification('Maximum 3 tags allowed', 'warning');
                input.value = '';
                return;
            }
            this.currentTags.push(val);
            this.renderTags();
            input.value = '';
        }
    }

    removeTag(tag) {
        this.currentTags = this.currentTags.filter(t => t !== tag);
        this.renderTags();
    }

    renderTags() {
        const preview = document.getElementById('noteTagPreview');
        if (!preview) return;
        preview.innerHTML = '';
        this.currentTags.forEach(tag => {
            const el = document.createElement('div');
            el.className = 'note-tag-item';
            el.innerHTML = `${this.escapeHTML(tag)}<span class="note-tag-remove" onclick="notesModule.removeTag('${tag.replace(/'/g, "\\'")}')">&times;</span>`;
            preview.appendChild(el);
        });
    }

    /* ==================== VIEW MODAL ==================== */
    openNoteViewModal(noteId) {
        this.currentViewNoteId = noteId;
        this.currentZoom = 1;
        const note = this.notes.find(n => n.id === noteId);
        if (!note) return;

        const modal = document.getElementById('noteViewModal');
        const title = document.getElementById('noteViewTitle');
        const updated = document.getElementById('noteViewUpdated');
        const content = document.getElementById('noteViewContent');
        const counter = document.getElementById('noteViewCounter');

        title.textContent = note.title;
        const up = new Date(note.lastUpdated);
        const cr = new Date(note.createdDate);
        updated.textContent = `Updated ${this.formatTimeAgo(up)} | Created ${cr.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
        content.innerHTML = note.content;
        this.applyZoom(content);

        const idx = this.notes.findIndex(n => n.id === noteId);
        counter.textContent = `${idx + 1} of ${this.notes.length}`;
        document.getElementById('prevNoteBtn').disabled = idx === 0;
        document.getElementById('nextNoteBtn').disabled = idx === this.notes.length - 1;

        this.updateMoreDropdown(note);
        this.updateZoomControls();

        modal.style.display = 'flex';
        this.closeMoreDropdown();
    }

    closeNoteViewModal() {
        document.getElementById('noteViewModal').style.display = 'none';
        this.currentViewNoteId = null;
        this.closeMoreDropdown();
    }

    navigateNote(direction) {
        if (!this.currentViewNoteId) return;
        const idx = this.notes.findIndex(n => n.id === this.currentViewNoteId);
        let nextIdx;
        if (direction === 'prev' && idx > 0) nextIdx = idx - 1;
        else if (direction === 'next' && idx < this.notes.length - 1) nextIdx = idx + 1;
        else return;
        this.currentZoom = 1;
        this.openNoteViewModal(this.notes[nextIdx].id);
    }

    applyZoom(el) {
        if (!el) return;
        const baseSize = 1.05, baseLH = 1.7;
        el.style.fontSize = `${baseSize * this.currentZoom}rem`;
        el.style.lineHeight = `${baseLH * (this.currentZoom > 1 ? 1 : this.currentZoom)}`;
        el.style.padding = this.currentZoom > 1 ? '15px' : '14px 18px';
        el.classList.toggle('zoomed', this.currentZoom !== 1);
        const display = document.getElementById('zoomLevelDisplay');
        if (display) display.textContent = `${Math.round(this.currentZoom * 100)}%`;
        this.updateZoomControls();
    }

    zoomIn() {
        if (this.currentZoom < 2) {
            this.currentZoom = Math.round((this.currentZoom + 0.1) * 10) / 10;
            this.applyZoom(document.getElementById('noteViewContent'));
            this.showZoomNotification(`Zoom: ${Math.round(this.currentZoom * 100)}%`);
        }
    }

    zoomOut() {
        if (this.currentZoom > 0.5) {
            this.currentZoom = Math.round((this.currentZoom - 0.1) * 10) / 10;
            this.applyZoom(document.getElementById('noteViewContent'));
            this.showZoomNotification(`Zoom: ${Math.round(this.currentZoom * 100)}%`);
        }
    }

    resetZoom() {
        this.currentZoom = 1;
        this.applyZoom(document.getElementById('noteViewContent'));
        this.showZoomNotification('Zoom reset to 100%');
    }

    updateZoomControls() {
        const inBtn = document.getElementById('zoomInBtn');
        const outBtn = document.getElementById('zoomOutBtn');
        const rBtn = document.getElementById('resetZoomBtn');
        if (inBtn) inBtn.disabled = this.currentZoom >= 2;
        if (outBtn) outBtn.disabled = this.currentZoom <= 0.5;
        if (rBtn) rBtn.disabled = this.currentZoom === 1;
    }

    showZoomNotification(msg) {
        let n = document.getElementById('zoomNotification');
        if (!n) {
            n = document.createElement('div');
            n.id = 'zoomNotification';
            document.body.appendChild(n);
        }
        n.innerHTML = `<i class="fas fa-search"></i> ${msg}`;
        clearTimeout(this.zoomNotificationTimer);
        this.zoomNotificationTimer = setTimeout(() => n?.parentNode?.removeChild(n), 1500);
    }

    /* ==================== DROPDOWN ==================== */
    updateMoreDropdown(note) {
        const menu = document.querySelector('.note-more-dropdown-menu');
        const moreBtn = document.querySelector('.note-more-btn');
        if (!menu || !moreBtn) return;

        const current = this.notes.find(n => n.id === this.currentViewNoteId);
        const archItem = current?.isArchived
            ? `<div class="note-more-dropdown-item" onclick="notesModule.restoreCurrentNote()"><i class="fas fa-undo"></i><span>Restore Note</span></div>`
            : `<div class="note-more-dropdown-item" onclick="notesModule.archiveCurrentNote()"><i class="fas fa-archive"></i><span>Archive Note</span></div>`;

        menu.innerHTML = `
            <div class="note-more-dropdown-item" onclick="notesModule.copyNoteContent()"><i class="fas fa-copy"></i><span>Copy Note</span></div>
            ${archItem}
            <div class="note-more-dropdown-item" onclick="notesModule.exportNote()"><i class="fas fa-download"></i><span>Export as Text</span></div>
            <div class="note-more-dropdown-item delete" onclick="notesModule.deleteCurrentNote()"><i class="fas fa-trash"></i><span>Delete Note</span></div>
        `;

        const newBtn = moreBtn.cloneNode(true);
        moreBtn.parentNode.replaceChild(newBtn, moreBtn);
        newBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleMoreDropdown(); });
    }

    toggleMoreDropdown() {
        const menu = document.querySelector('.note-more-dropdown-menu');
        if (!menu) return;
        menu.classList.toggle('show');
        if (menu.classList.contains('show')) {
            setTimeout(() => document.addEventListener('click', this._outsideHandler = this.closeDropdownOnClickOutside.bind(this)), 0);
        } else {
            document.removeEventListener('click', this._outsideHandler);
        }
    }

    closeMoreDropdown() {
        const menu = document.querySelector('.note-more-dropdown-menu');
        if (menu) menu.classList.remove('show');
        if (this._outsideHandler) document.removeEventListener('click', this._outsideHandler);
    }

    closeDropdownOnClickOutside(e) {
        const container = document.querySelector('.note-view-more-dropdown');
        const menu = document.querySelector('.note-more-dropdown-menu');
        if (container && menu && !container.contains(e.target) && menu.classList.contains('show')) {
            this.closeMoreDropdown();
        }
    }

    copyNoteContent() {
        if (!this.currentViewNoteId) return;
        const note = this.notes.find(n => n.id === this.currentViewNoteId);
        if (!note) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = note.content;
        const plain = tmp.textContent || tmp.innerText || '';
        navigator.clipboard.writeText(`${note.title}\n\n${plain}`)
            .then(() => this.showNotification('Note copied to clipboard'))
            .catch(() => this.showNotification('Failed to copy', 'error'));
    }

    exportNote() {
        if (!this.currentViewNoteId) return;
        const note = this.notes.find(n => n.id === this.currentViewNoteId);
        if (!note) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = note.content;
        const plain = tmp.textContent || tmp.innerText || '';
        const text = `=== ${note.title} ===\n\nUpdated: ${note.lastUpdated}\nTags: ${note.tags.join(', ')}\nPinned: ${note.isPinned ? 'Yes' : 'No'}\n\n${plain}\n\n--- End of Note ---`;
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${note.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.txt`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.closeMoreDropdown();
    }

    archiveCurrentNote() { if (this.currentViewNoteId) { this.archiveNote(this.currentViewNoteId); this.closeNoteViewModal(); } }
    restoreCurrentNote() { if (this.currentViewNoteId) { this.restoreNote(this.currentViewNoteId); this.closeNoteViewModal(); } }
    deleteCurrentNote()  { if (this.currentViewNoteId) { this.deleteNote(this.currentViewNoteId); } }

    /* ==================== SEARCH / FILTER ==================== */
    handleSearch(term) {
        const grid = document.getElementById('notesGrid');
        if (!grid) return;
        const t = term.toLowerCase().trim();
        const cards = grid.querySelectorAll('.note-card');
        let visible = 0;

        cards.forEach(card => {
            const title = card.querySelector('.note-card-title')?.textContent.toLowerCase() || '';
            const tags = Array.from(card.querySelectorAll('.note-tag-pill')).map(x => x.textContent.toLowerCase());
            const match = title.includes(t) || tags.some(x => x.includes(t));
            card.style.display = (t === '' || match) ? 'flex' : 'none';
            if (t === '' || match) visible++;
        });

        const existing = grid.querySelector('.search-empty-state');
        if (existing) existing.remove();
        if (t && visible === 0) this.showSearchEmptyState(t);

        this.updateSearchResultsCount(t, visible, cards.length);
    }

    showSearchEmptyState(term) {
        const grid = document.getElementById('notesGrid');
        if (!grid) return;
        const el = document.createElement('div');
        el.className = 'search-empty-state';
        el.innerHTML = `
            <i class="fas fa-search"></i>
            <h3>No notes found</h3>
            <p>No notes match "<strong>${this.escapeHTML(term)}</strong>"</p>
            <p>Try searching by title or tag</p>
        `;
        grid.appendChild(el);
    }

    updateSearchResultsCount(term, visible, total) {
        const input = document.getElementById('noteSearch');
        const container = input?.parentElement;
        if (!container) return;
        container.querySelector('.search-results-count')?.remove();
        if (!term) return;

        const el = document.createElement('div');
        el.className = 'search-results-count';
        el.innerHTML = `<span>${visible}/${total}</span><button class="btn-clear-search" title="Clear"><i class="fas fa-times"></i></button>`;
        container.appendChild(el);
        el.querySelector('.btn-clear-search')?.addEventListener('click', () => {
            input.value = '';
            this.handleSearch('');
        });
    }

    updateNotesDisplay() {
        const grid = document.getElementById('notesGrid');
        if (!grid) return;
        grid.innerHTML = this.renderNotesGrid();
        this.updateActiveFilterCount();
    }

    renderNotesGrid() {
        const grid = document.getElementById('notesGrid');
        if (!grid) return '';
        const filter = document.querySelector('.tab.icon.active')?.dataset.filter || 'all';

        if (this.notes.length === 0) return this.getEmptyStateHTML(filter);

        let list = [...this.notes];
        switch (filter) {
            case 'pinned':   list = list.filter(n => !n.isArchived && n.isPinned); break;
            case 'archived': list = list.filter(n => n.isArchived); break;
            case 'recent':   list = list.filter(n => !n.isArchived && this.isRecent(n)); break;
            case 'tags':     list = list.filter(n => !n.isArchived && n.tags && n.tags.length > 0); break;
            default:         list = list.filter(n => !n.isArchived);
        }

        list.sort((a, b) => {
            if (a.isPinned && !b.isPinned) return -1;
            if (!a.isPinned && b.isPinned) return 1;
            const ta = a.lastModified || new Date(a.lastUpdated).getTime();
            const tb = b.lastModified || new Date(b.lastUpdated).getTime();
            return tb - ta;
        });

        if (list.length === 0) return this.getEmptyStateHTML(filter);

        return list.map(note => {
            const timeAgo = note.lastUpdated ? this.formatTimeAgo(note.lastUpdated) : 'Just now';
            const iconClass = note.isArchived ? 'fa-archive'
                            : note.isPinned  ? 'fa-thumbtack note-pinned'
                                             : 'fa-file-alt';

            const tagsHTML = (note.tags && note.tags.length > 0)
                ? note.tags.slice(0, 3).map(t =>
                    `<span class="note-tag-pill">${this.escapeHTML(t.length > 12 ? t.slice(0, 10) + '…' : t)}</span>`
                  ).join('')
                : '';

            const actions = note.isArchived
                ? `<button class="note-card-action restore-action" onclick="event.stopPropagation(); notesModule.restoreNote(${note.id})" title="Restore"><i class="fas fa-undo"></i></button>
                   <button class="note-card-action delete-action"  onclick="event.stopPropagation(); notesModule.deleteNote(${note.id})"  title="Delete"><i class="fas fa-trash"></i></button>`
                : `<button class="note-card-action pin-action"     onclick="event.stopPropagation(); notesModule.togglePin(${note.id})"   title="${note.isPinned ? 'Unpin' : 'Pin'}"><i class="fas fa-thumbtack ${note.isPinned ? 'note-pinned' : ''}"></i></button>
                   <button class="note-card-action archive-action" onclick="event.stopPropagation(); notesModule.archiveNote(${note.id})" title="Archive"><i class="fas fa-archive"></i></button>
                   <button class="note-card-action edit-action"    onclick="event.stopPropagation(); notesModule.editNote(${note.id})"    title="Edit"><i class="fas fa-edit"></i></button>`;

            return `
                <div class="note-card ${note.isArchived ? 'archived' : ''}" data-note-id="${note.id}">
                    <div class="note-card-icon">
                        <i class="fas ${iconClass}"></i>
                    </div>
                    <div class="note-card-info">
                        <div class="note-card-title">${this.escapeHTML(note.title)}</div>
                        <div class="note-card-meta">
                            <span><i class="fas fa-clock"></i> ${timeAgo}</span>
                            ${tagsHTML}
                            ${note.isArchived ? '<span class="archived-indicator">(Archived)</span>' : ''}
                        </div>
                    </div>
                    <div class="note-card-actions">
                        ${actions}
                    </div>
                </div>
            `;
        }).join('');
    }

    isRecent(note) {
        if (!note.lastUpdated) return false;
        const t = note.lastUpdated;
        return t.includes('Just now') || t.includes('m ago') || t.includes('h ago') || t.includes('d ago');
    }

    getEmptyStateHTML(filter) {
        const map = {
            'all':      ['fa-sticky-note', 'No notes yet', 'Click below to create your first note.'],
            'pinned':   ['fa-thumbtack',   'No pinned notes', 'Pin important notes to see them here.'],
            'archived': ['fa-archive',     'No archived notes', 'Archive notes to keep them out of your main view.'],
            'recent':   ['fa-clock',       'No recent notes', 'Notes edited recently will appear here.'],
            'tags':     ['fa-tags',        'No tagged notes', 'Add tags to organize your notes better.']
        };
        const [icon, title, desc] = map[filter] || map['all'];
        return `
            <div class="empty-state">
                <div class="empty-state-icon"><i class="fas ${icon}"></i></div>
                <h3>${title}</h3>
                <p>${desc}</p>
            </div>
        `;
    }

    getLoadingStateHTML() {
        return `
            <div class="loading-state">
                <div class="loading-spinner"><i class="fas fa-spinner fa-spin"></i></div>
                <p>Loading your notes...</p>
            </div>
        `;
    }

    updateActiveFilterCount() {
        const countEl = document.getElementById('filterCountValue');
        if (!countEl) return;
        const filter = document.querySelector('.tab.icon.active')?.dataset.filter || 'all';
        let count = 0;
        switch (filter) {
            case 'all':      count = this.getActiveNotes().length; break;
            case 'pinned':   count = this.getActiveNotes().filter(n => n.isPinned).length; break;
            case 'archived': count = this.notes.filter(n => n.isArchived).length; break;
            case 'recent':   count = this.getActiveNotes().filter(n => this.isRecent(n)).length; break;
            case 'tags':     count = this.getActiveNotes().filter(n => n.tags && n.tags.length > 0).length; break;
            default:         count = this.getActiveNotes().length;
        }
        countEl.textContent = count;
        const wrap = document.getElementById('activeFilterCount');
        if (wrap) {
            wrap.classList.add('pulse');
            setTimeout(() => wrap.classList.remove('pulse'), 300);
        }
    }

    /* ==================== TEXT PROCESSING ==================== */
    moveCursor(direction) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        try {
            sel.modify(
                'move',
                (direction === 'left' || direction === 'up') ? 'backward' : 'forward',
                (direction === 'up' || direction === 'down') ? 'line' : 'character'
            );
        } catch {}
    }

    copySelection() {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        navigator.clipboard?.writeText(sel.toString())
            .then(() => this.setEditorStatus('Copied'))
            .catch(() => document.execCommand('copy'));
    }

    cutSelection() {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        navigator.clipboard?.writeText(sel.toString())
            .then(() => { document.execCommand('delete'); this.setEditorStatus('Cut'); })
            .catch(() => document.execCommand('cut'));
    }

    async pasteFromClipboard() {
        try {
            const text = await navigator.clipboard.readText();
            document.execCommand('insertText', false, text);
            this.setEditorStatus('Pasted');
        } catch { document.execCommand('paste'); }
    }

    setEditorStatus(text) {
        const s = document.getElementById('contentStatus');
        if (!s) return;
        s.textContent = text;
        clearTimeout(this.statusTimer);
        this.statusTimer = setTimeout(() => s.textContent = 'Ready', 1200);
    }

    importTextFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.txt,.md,.text';
        input.style.display = 'none';
        input.addEventListener('change', async (e) => {
            const f = e.target.files[0];
            if (!f) return;
            if (f.size > 2 * 1024 * 1024) {
                this.showNotification('File too large. Max 2MB.', 'warning');
                return;
            }
            try {
                const text = await this.readFileAsText(f);
                this.processImportedText(f.name, text);
            } catch { this.showNotification('Error reading file', 'error'); }
            document.body.removeChild(input);
        });
        document.body.appendChild(input);
        input.click();
    }

    readFileAsText(file) {
        return new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = e => res(e.target.result);
            r.onerror = rej;
            r.readAsText(file);
        });
    }

    processImportedText(fileName, content) {
        const lines = content.split('\n');
        let title = '';
        for (const line of lines) {
            if (line.trim() && line.length < 100 && !line.startsWith('#') && !line.startsWith('//')) {
                title = line.trim(); break;
            }
        }
        if (!title) {
            title = fileName.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
            title = title.charAt(0).toUpperCase() + title.slice(1);
        }
        if (title.length > 50) title = title.slice(0, 47) + '...';
        const html = this.convertTextToHTML(content);
        this.fillEditorWithImportedContent(title, html);
    }

    convertTextToHTML(text) {
        const lines = text.split('\n');
        let out = '', inP = false;
        for (const line of lines) {
            const t = line.trim();
            if (t === '') { if (inP) { out += '</p>'; inP = false; } out += '<br>'; continue; }
            if (t.startsWith('# '))   { if (inP) { out += '</p>'; inP = false; } out += `<h2>${this.escapeHTML(t.slice(2))}</h2>`; }
            else if (t.startsWith('## '))  { if (inP) { out += '</p>'; inP = false; } out += `<h3>${this.escapeHTML(t.slice(3))}</h3>`; }
            else if (t.startsWith('### ')) { if (inP) { out += '</p>'; inP = false; } out += `<h4>${this.escapeHTML(t.slice(4))}</h4>`; }
            else if (t.startsWith('- ') || t.startsWith('* ')) {
                if (!inP) { out += '<ul>'; inP = true; }
                out += `<li>${this.escapeHTML(t.slice(2))}</li>`;
            }
            else if (/^\d+\.\s/.test(t)) {
                if (!inP) { out += '<ol>'; inP = true; }
                out += `<li>${this.escapeHTML(t.replace(/^\d+\.\s/, ''))}</li>`;
            }
            else {
                if (!inP) { out += '<p>'; inP = true; } else out += '<br>';
                out += this.escapeHTML(t);
            }
        }
        if (inP) out += '</p>';
        return out || this.escapeHTML(text);
    }

    fillEditorWithImportedContent(title, content) {
        this.clearEditor();
        const t = document.getElementById('noteTitle');
        const c = document.getElementById('noteContent');
        if (t) t.value = title;
        if (c) {
            c.innerHTML = content;
            this.updateCharacterCount();
            setTimeout(() => {
                c.focus();
                const r = document.createRange();
                const s = window.getSelection();
                r.selectNodeContents(c); r.collapse(false);
                s.removeAllRanges(); s.addRange(r);
            }, 50);
        }
        this.showNotification('Text imported. Edit and save as a new note.');
    }

    escapeHTML(str) {
        if (!str) return '';
        const d = document.createElement('div');
        d.textContent = str;
        return d.innerHTML;
    }

    async importData(file) {
        const r = new FileReader();
        r.onload = async (e) => {
            try {
                const data = JSON.parse(e.target.result);
                if (!data.notes || !Array.isArray(data.notes)) throw new Error('Invalid format');
                const existing = new Set(this.notes.map(n => n.id));
                let maxId = Math.max(...this.notes.map(n => n.id), 0);
                data.notes.forEach(n => {
                    if (!existing.has(n.id)) this.notes.push(n);
                    else { n.id = ++maxId; this.notes.push(n); }
                });
                await this.saveData();
                this.updateNotesDisplay();
                this.showNotification(`Imported ${data.notes.length} notes`);
            } catch (err) {
                this.showNotification('Error importing: ' + err.message, 'error');
            }
        };
        r.readAsText(file);
    }

    /* ==================== UTILITIES ==================== */
    formatTimeAgo(timestamp) {
        if (!timestamp) return 'Just now';
        const now = new Date();
        const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
        const sec = Math.floor((now - date) / 1000);
        if (sec < 60) return 'Just now';
        const min = Math.floor(sec / 60);
        if (min < 60) return `${min}m ago`;
        const hrs = Math.floor(min / 60);
        if (hrs < 24) return `${hrs}h ago`;
        const days = Math.floor(hrs / 24);
        if (days < 7) return `${days}d ago`;
        const wks = Math.floor(days / 7);
        if (wks < 4) return `${wks}w ago`;
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: days < 365 ? undefined : 'numeric' });
    }

    copyToClipboardAndNotify(text, message) {
        navigator.clipboard.writeText(text)
            .then(() => this.showNotification(message))
            .catch(() => this.showNotification('Failed to copy', 'error'));
    }

    showNotification(message, type = 'success') {
        if (window.toastManager) window.toastManager.show(message, type);
        else console.log(`[${type.toUpperCase()}] ${message}`);
    }

    /* ==================== RESET ==================== */
    async resetDataForLogout() {
        try {
            if (this.firebaseListeners.notes) {
                const homeDb = window.authModule?.getHomeDatabaseInstance();
                if (homeDb && homeDb.db) {
                    const encodedPhone = window.authModule.encodePhone(window.authModule.currentUser?.phone);
                    if (encodedPhone) {
                        const ref = homeDb.db.ref(`userData/${encodedPhone}/notesModuleData/notes`);
                        const l = this.firebaseListeners.notes;
                        if (l.added)   ref.off('child_added', l.added);
                        if (l.changed) ref.off('child_changed', l.changed);
                        if (l.removed) ref.off('child_removed', l.removed);
                    }
                }
            }
            if (this.db) {
                const tx = this.db.transaction(['notes', 'syncMetadata'], 'readwrite');
                tx.objectStore('notes').clear();
                tx.objectStore('syncMetadata').clear();
            }
            this.notes = [];
            this.currentTags = [];
            this.editingNoteId = null;
            this.currentZoom = 1;
            this.currentViewNoteId = null;
            this.pendingOperations.clear();
            this.firebaseListeners = {};
            if (document.getElementById('notesGrid')) this.updateNotesDisplay();
            return true;
        } catch (err) {
            console.error('Error resetting notes:', err);
            return false;
        }
    }

    async clearLocalData() {
        try {
            if (this.db) {
                const tx = this.db.transaction(['notes', 'syncMetadata'], 'readwrite');
                tx.objectStore('notes').clear();
                tx.objectStore('syncMetadata').clear();
            }
            this.notes = [];
            this.currentTags = [];
            this.editingNoteId = null;
            this.currentZoom = 1;
            this.currentViewNoteId = null;
            this.pendingOperations.clear();
            this.firebaseListeners = {};
            return true;
        } catch (err) { console.error('Error clearing notes:', err); return false; }
    }

    /* ==================== RENDER ==================== */
    render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) { console.error('Notes container not found:', containerId); return; }

        container.innerHTML = this.getNotesHTML();
        this.attachEventListeners();
        this.initializeEditor();

        setTimeout(() => {
            if (this.notes && this.notes.length > 0) this.updateNotesDisplay();
            else this.loadFromIndexedDB().then(() => this.updateNotesDisplay());
        }, 50);
    }

    getNotesHTML() {
        const hasNotes = this.notes && this.notes.length > 0;
        const gridContent = hasNotes ? this.renderNotesGrid() : this.getLoadingStateHTML();

        return `
        <div class="notes-container">

            <!-- Module header card -->
            <div class="module-card">
                <div class="module-icon" style="color: var(--primary);">
                    <i class="fas fa-sticky-note"></i>
                </div>
                <div class="module-info">
                    <div class="module-title">Notes Manager</div>
                    <div class="module-description">Organize your thoughts and ideas</div>
                </div>
            </div>

            <!-- Editor -->
            <div class="note-editor-section">
                <form id="noteForm" class="note-form-inline">
                    <input type="hidden" id="noteId">
                    <div class="note-editor-container-inline">

                        <div class="note-editor-header">
                            <div class="note-editor-header-left">
                                <i class="fas fa-edit"></i>
                                <span class="note-editor-title" id="noteEditorTitle">Create New Note</span>
                            </div>
                            <span class="note-editor-badge">
                                <i class="fas fa-pencil-alt"></i> Draft
                            </span>
                        </div>

                        <div class="note-editor-toolbar">
                            <div class="note-toolbar-group">
                                <button type="button" class="note-toolbar-btn" data-clip="import" title="Import File"><i class="fas fa-file-import"></i></button>
                                <button type="button" class="note-toolbar-btn" data-clip="clear" title="Clear"><i class="fas fa-broom"></i></button>
                            </div>
                            <div class="note-toolbar-group">
                                <button type="button" class="note-toolbar-btn" data-command="undo" title="Undo"><i class="fas fa-undo"></i></button>
                                <button type="button" class="note-toolbar-btn" data-command="redo" title="Redo"><i class="fas fa-redo"></i></button>
                            </div>
                            <div class="note-toolbar-group">
                                <button type="button" class="note-toolbar-btn" data-clip="copy" title="Copy"><i class="fas fa-copy"></i></button>
                                <button type="button" class="note-toolbar-btn" data-clip="cut" title="Cut"><i class="fas fa-cut"></i></button>
                                <button type="button" class="note-toolbar-btn" data-clip="paste" title="Paste"><i class="fas fa-paste"></i></button>
                            </div>
                            <div class="note-toolbar-group">
                                <button type="button" class="note-toolbar-btn" data-command="bold" title="Bold"><i class="fas fa-bold"></i></button>
                                <button type="button" class="note-toolbar-btn" data-command="italic" title="Italic"><i class="fas fa-italic"></i></button>
                                <button type="button" class="note-toolbar-btn" data-command="underline" title="Underline"><i class="fas fa-underline"></i></button>
                            </div>
                            <div class="note-toolbar-group">
                                <button type="button" class="note-toolbar-btn" data-command="insertUnorderedList" title="Bullet List"><i class="fas fa-list-ul"></i></button>
                                <button type="button" class="note-toolbar-btn" data-command="insertOrderedList" title="Numbered List"><i class="fas fa-list-ol"></i></button>
                            </div>
                            <div class="note-toolbar-group">
                                <button type="button" class="note-toolbar-btn" data-move="left" title="←"><i class="fas fa-arrow-left"></i></button>
                                <button type="button" class="note-toolbar-btn" data-move="right" title="→"><i class="fas fa-arrow-right"></i></button>
                                <button type="button" class="note-toolbar-btn" data-move="up" title="↑"><i class="fas fa-arrow-up"></i></button>
                                <button type="button" class="note-toolbar-btn" data-move="down" title="↓"><i class="fas fa-arrow-down"></i></button>
                            </div>
                        </div>

                        <div class="note-title-section">
                            <div class="note-title-wrapper editor-title-wrapper">
                                <div class="note-title-icon-wrapper"><i class="fas fa-heading"></i></div>
                                <input type="text" class="note-title-input" id="noteTitle"
                                       placeholder="Enter note title..." maxlength="32" autocomplete="off">
                                <div class="note-title-counter" id="noteTitleCounter">0/32</div>
                            </div>
                        </div>

                        <div class="note-content-section">
                            <div class="note-content-header">
                                <div class="note-content-header-left">
                                    <i class="fas fa-paragraph"></i>
                                    <span>Content</span>
                                </div>
                                <div class="note-content-stats">
                                    <span class="stat-item"><i class="fas fa-font"></i><span id="charCountValue">0</span></span>
                                    <span class="stat-item"><i class="fas fa-file-word"></i><span id="wordCountValue">0</span></span>
                                </div>
                            </div>
                            <div class="note-editor-content-wrapper">
                                <div class="note-editor-content-inline" id="noteContent"
                                     contenteditable="true"
                                     placeholder="Start writing your note here..."></div>
                            </div>
                        </div>

                        <div class="note-tags-section">
                            <div class="note-tags-header">
                                <i class="fas fa-tags"></i>
                                <span>Tags</span>
                                <span class="tags-limit">(max 3)</span>
                            </div>
                            <div class="note-tags-input-container">
                                <div class="note-tag-preview" id="noteTagPreview"></div>
                                <input type="text" class="note-tag-input" id="noteTagInput"
                                       placeholder="Add tag and press Enter" maxlength="20">
                            </div>
                        </div>

                        <div class="note-editor-footer">
                            <div class="note-editor-status">
                                <span id="contentStatus" class="status-badge"><i class="fas fa-circle"></i> Ready</span>
                                <span class="last-saved" id="lastSavedStatus"></span>
                            </div>
                            <div class="note-editor-actions">
                                <button type="button" class="btn btn-secondary" id="cancelEditBtn" style="display: none;">
                                    <i class="fas fa-times"></i> Cancel
                                </button>
                                <button class="btn btn-primary" id="saveNoteBtn">
                                    <i class="fas fa-save"></i> Save Note
                                </button>
                            </div>
                        </div>
                    </div>
                </form>
            </div>

            <!-- Search + filters -->
            <div class="notes-actions">
                <div class="notes-search">
                    <i class="fas fa-search"></i>
                    <input type="text" placeholder="Search notes..." id="noteSearch">
                </div>
                <div id="filterIcon" class="filter-design">
                    <div class="filter-container icon">
                        <div class="tab icon active" data-filter="all" title="All Notes"><i class="fas fa-th-large"></i></div>
                        <div class="tab icon" data-filter="recent" title="Recent"><i class="fas fa-clock"></i></div>
                        <div class="tab icon" data-filter="pinned" title="Pinned"><i class="fas fa-thumbtack"></i></div>
                        <div class="tab icon" data-filter="archived" title="Archived"><i class="fas fa-archive"></i></div>
                        <div class="tab icon" data-filter="tags" title="Tagged"><i class="fas fa-tags"></i></div>
                        <div class="active-filter-count" id="activeFilterCount"><span id="filterCountValue">0</span></div>
                    </div>
                </div>
            </div>

            <!-- Notes list -->
            <div class="notes-grid" id="notesGrid">${gridContent}</div>
        </div>

        <!-- View modal -->
        <div class="note-view-modal" id="noteViewModal">
            <div class="note-view-modal-content">
                <div class="note-view-modal-header">
                    <div class="note-card-action"><i class="fas fa-file-alt"></i></div>
                    <div class="note-view-title-section">
                        <h3 class="note-view-title" id="noteViewTitle"></h3>
                        <div class="note-view-meta">
                            <span class="note-view-updated" id="noteViewUpdated"></span>
                        </div>
                    </div>
                    <div class="note-view-actions">
                        <div class="note-view-more-dropdown">
                            <button class="note-more-btn"><i class="fas fa-ellipsis-vertical"></i></button>
                            <div class="note-more-dropdown-menu"></div>
                        </div>
                        <button class="note-view-close-modal">&times;</button>
                    </div>
                </div>
                <div class="note-view-content" id="noteViewContent"></div>
                <div class="note-view-footer">
                    <div class="zoom-controls">
                        <button class="zoom-action-btn" id="zoomOutBtn"><i class="fas fa-search-minus"></i></button>
                        <span class="zoom-level" id="zoomLevelDisplay">100%</span>
                        <button class="zoom-action-btn" id="zoomInBtn"><i class="fas fa-search-plus"></i></button>
                        <button class="zoom-action-btn" id="resetZoomBtn"><i class="fas fa-expand-arrows-alt"></i></button>
                    </div>
                    <div class="note-view-navigation">
                        <button class="btn" id="prevNoteBtn"><i class="fas fa-chevron-left"></i></button>
                        <span class="note-view-counter" id="noteViewCounter"></span>
                        <button class="btn" id="nextNoteBtn"><i class="fas fa-chevron-right"></i></button>
                    </div>
                </div>
            </div>
        </div>
        `;
    }

    attachEventListeners() {
        document.getElementById('saveNoteBtn')?.addEventListener('click', (e) => this.handleNoteSubmit(e));
        document.getElementById('cancelEditBtn')?.addEventListener('click', () => this.cancelEdit());
        document.getElementById('noteSearch')?.addEventListener('input', (e) => this.handleSearch(e.target.value));

        document.querySelectorAll('.tab.icon').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.tab.icon').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this.updateNotesDisplay();
                this.updateActiveFilterCount();
            });
        });

        document.getElementById('noteTagInput')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); this.addTag(); }
        });

        document.querySelector('.note-view-close-modal')?.addEventListener('click', () => this.closeNoteViewModal());
        document.getElementById('prevNoteBtn')?.addEventListener('click', () => this.navigateNote('prev'));
        document.getElementById('nextNoteBtn')?.addEventListener('click', () => this.navigateNote('next'));
        document.getElementById('zoomInBtn')?.addEventListener('click', () => this.zoomIn());
        document.getElementById('zoomOutBtn')?.addEventListener('click', () => this.zoomOut());
        document.getElementById('resetZoomBtn')?.addEventListener('click', () => this.resetZoom());

        this.initializeMoreDropdown();
        this.attachNoteCardClickListeners();
    }

    initializeMoreDropdown() {
        const moreBtn = document.querySelector('.note-more-btn');
        if (!moreBtn) return;
        const newBtn = moreBtn.cloneNode(true);
        moreBtn.parentNode.replaceChild(newBtn, moreBtn);
        newBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleMoreDropdown(); });
    }

    attachNoteCardClickListeners() {
        const grid = document.getElementById('notesGrid');
        if (!grid) return;
        grid.addEventListener('click', (e) => {
            const card = e.target.closest('.note-card');
            if (card && !e.target.closest('.note-card-action')) {
                this.openNoteViewModal(parseInt(card.dataset.noteId));
            }
        });
    }
}

/* Initialize */
let notesModule;
document.addEventListener('DOMContentLoaded', function () {
    notesModule = new NotesModule();
    window.notesModule = notesModule;

    window.addEventListener('authSuccess', async () => {
        if (notesModule) await notesModule.initFirebaseSync();
    });
    window.addEventListener('authLogout', function () {
        if (notesModule) notesModule.resetDataForLogout();
    });
});