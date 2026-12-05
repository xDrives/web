// Zipper Module – Secure File Encryption/Decryption (Password Optional)
class ZipperModule {
    constructor() {
        this.currentFiles = [];
        this.batchQueue = [];
        this.isProcessing = false;
        this.progress = {
            total: 0,
            processed: 0,
            successful: 0,
            failed: 0,
            startTime: null
        };

        this.init();
    }

    init() {
        console.log('Zipper Module initialized');
    }

    render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) {
            console.error('Zipper container not found:', containerId);
            return;
        }
        container.innerHTML = this.getZipperHTML();
        this.attachEventListeners();
    }

    getZipperHTML() {
        return `
        <div class="zipper-module">
            <!-- Module Header Card -->
            <div class="module-card">
                <div class="module-icon" style="color: var(--primary);">
                    <i class="fas fa-lock"></i>
                </div>
                <div class="module-info">
                    <div class="module-title">Secure File Vault</div>
                    <div class="module-description">AES-256 file encryption with batch processing</div>
                </div>
            </div>

            <!-- Main content -->
            <div class="zipper-content">
                <!-- ========== FILE SELECTION CARD ========== -->
                <div class="section-card">
                    <div class="section-card-header">
                        <div class="section-card-title">
                            <i class="fas fa-folder-open"></i>
                            <span>File Selection</span>
                        </div>
                        <span class="section-card-badge">
                            <i class="fas fa-upload"></i>
                            Drop or Click
                        </span>
                    </div>
                    <div class="section-card-content">
                        <div class="file-selection-row">
                            <!-- Drop zone -->
                            <div class="file-drop-zone-wrapper">
                                <div class="form-group" style="margin-bottom:0;">
                                    <div class="file-input-area" id="fileDropZone">
                                        <div class="file-input-content" id="dropZonePrompt">
                                            <i class="fas fa-cloud-upload-alt"></i>
                                            <h4>Drop files here or click to browse</h4>
                                            <p class="file-input-subtitle">Supports multiple files • Max 100MB each</p>
                                        </div>
                                        <input type="file" id="fileInput" multiple class="hidden-file-input">
                                    </div>
                                </div>
                            </div>

                            <!-- Operation Type (unchanged) -->
                            <div class="operation-type-wrapper">
                                <div class="form-group operation-type-compact" style="margin-bottom:0;">
                                    <label class="operation-option-label" data-value="encrypt">
                                        <input type="radio" name="operationType" value="encrypt" checked>
                                        <span class="operation-option-icon"><i class="fas fa-lock"></i></span>
                                        <span class="operation-option-content">
                                            <span class="operation-option-text">Encrypt Files</span>
                                            <span class="operation-option-desc">Secure with AES‑256</span>
                                        </span>
                                    </label>
                                    <label class="operation-option-label" data-value="decrypt">
                                        <input type="radio" name="operationType" value="decrypt">
                                        <span class="operation-option-icon"><i class="fas fa-unlock"></i></span>
                                        <span class="operation-option-content">
                                            <span class="operation-option-text">Decrypt Files</span>
                                            <span class="operation-option-desc">Restore encrypted files</span>
                                        </span>
                                    </label>
                                </div>
                            </div>
                        </div>
                        <!-- Selected Files List (shown/hidden by JS) -->
                        <div class="selected-files-container" id="selectedFilesContainer" style="display:none;">
                            <span class="section-card-label"><i class="fas fa-list"></i> Selected Files</span>
                            <div class="selected-files-list" id="selectedFilesList">
                                <!-- dynamically populated -->
                            </div>
                        </div>
                    </div>
                    <!-- ====== CARD FOOTER ====== -->
                    <div class="section-card-footer" id="selectedFilesFooter">
                        <div class="footer-left">
                            <span id="selectedFilesFooterInfo">No files selected</span>
                        </div>
                        <div class="footer-right">
                            <button class="btn btn-outline btn-sm" id="clearFilesFooterBtn">
                                <i class="fas fa-times"></i> Clear All
                            </button>
                        </div>
                    </div>
                </div>

                <!-- ========== SECURITY & PROCESSING + PROGRESS ========== -->
                <div class="section-card">
                    <div class="section-card-header">
                        <div class="section-card-title">
                            <i class="fas fa-shield-alt"></i>
                            <span>Security &amp; Processing</span>
                        </div>
                        <span class="section-card-badge">
                            <i class="fas fa-cogs"></i>
                            Configure
                        </span>
                    </div>
                    <div class="section-card-content">
                        <!-- Password -->
                        <div class="form-group">
                            <label class="form-label">
                                <i class="fas fa-key"></i> Security Password
                                <span class="password-required" id="passwordRequired">Optional</span>
                            </label>
                            <div class="password-input-wrapper">
                                <input type="password" id="password" 
                                    placeholder="Enter password (optional)" 
                                    class="form-input password-input">
                                <button type="button" class="password-toggle" id="passwordToggle">
                                    <i class="fas fa-eye"></i>
                                </button>
                            </div>
                            <div class="strength-meter" id="strengthMeter">
                                <div class="meter-container">
                                    <div class="meter-bar" id="passwordBar"></div>
                                </div>
                                <div class="strength-text" id="strengthText">
                                    No password (optional)
                                </div>
                            </div>
                            <div class="form-help">
                                <i class="fas fa-info-circle"></i>
                                If you leave the password blank, the files will be encoded with a default key (not secure).
                            </div>
                        </div>

                        <!-- ===== PROGRESS SECTION ===== -->
                        <hr style="border-color:var(--border); margin:20px 0 12px 0;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                            <span style="font-weight:600; font-size:0.9rem;">
                                <i class="fas fa-chart-line" style="color:var(--primary);"></i> Progress
                            </span>
                            <span class="progress-percent" id="overallPercent">0%</span>
                        </div>
                        <div class="status-indicator" id="statusIndicator"></div>
                        <div class="progress-section" id="progressSection" style="display: none;">
                            <!-- Main Overall Progress Bar -->
                            <div class="progress-group" style="margin-bottom:12px;">
                                <div class="progress-header">
                                    <div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1;">
                                        <span class="current-file-info" id="currentFileInfo" style="font-size:0.85rem; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">No file</span>
                                        <span class="current-operation" id="currentOperation" style="font-size:0.65rem; background:rgba(33,158,188,0.12); padding:1px 8px; border-radius:10px; color:var(--primary); flex-shrink:0;">—</span>
                                    </div>
                                    <span class="file-percent" id="filePercent" style="font-weight:600; font-size:0.8rem; min-width:32px; text-align:right;">0%</span>
                                </div>
                                <div class="progress-bar">
                                    <div class="progress-fill file" id="fileProgress" style="width:0%; height:100%; border-radius:2px;"></div>
                                </div>
                                <div class="progress-stats">
                                    <span id="progressStats">0/0 files</span>
                                    <span id="speedStats">0 MB/s</span>
                                    <span id="timeElapsed">0s</span>
                                </div>
                            </div>

                            <!-- Quick Stats & Controls -->
                            <div class="quick-results-summary" style="margin-bottom:16px;">
                                <div class="results-stats" style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
                                    <div class="result-item success" style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:var(--radius-sm); padding:4px 10px; display:flex; align-items:center; gap:6px;">
                                        <div class="stat-icon" style="color:var(--success);"><i class="fas fa-check-circle"></i></div>
                                        <span class="result-label" style="font-size:0.7rem;">Success:</span>
                                        <span class="result-value" id="successCount" style="font-weight:600; margin-left:auto;">0</span>
                                    </div>
                                    <div class="result-item processing" style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:var(--radius-sm); padding:4px 10px; display:flex; align-items:center; gap:6px;">
                                        <div class="stat-icon" style="color:var(--primary);"><i class="fas fa-sync-alt"></i></div>
                                        <span class="result-label" style="font-size:0.7rem;">Processing:</span>
                                        <span class="result-value" id="processingCount" style="font-weight:600; margin-left:auto;">0</span>
                                    </div>
                                    <div class="result-item failed" style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:var(--radius-sm); padding:4px 10px; display:flex; align-items:center; gap:6px;">
                                        <div class="stat-icon" style="color:var(--danger);"><i class="fas fa-times-circle"></i></div>
                                        <span class="result-label" style="font-size:0.7rem;">Failed:</span>
                                        <span class="result-value" id="failedCount" style="font-weight:600; margin-left:auto;">0</span>
                                    </div>
                                    <div class="result-item remaining" style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:var(--radius-sm); padding:4px 10px; display:flex; align-items:center; gap:6px;">
                                        <div class="stat-icon" style="color:var(--warning);"><i class="fas fa-clock"></i></div>
                                        <span class="result-label" style="font-size:0.7rem;">Remaining:</span>
                                        <span class="result-value" id="remainingCount" style="font-weight:600; margin-left:auto;">0</span>
                                    </div>           
                                </div>

                                <div class="processing-controls" style="display:flex; gap:10px; flex-wrap:wrap;">
                                    <button class="btn btn-outline btn-sm" id="pauseBtn" disabled>
                                        <i class="fas fa-pause"></i> Pause
                                    </button>
                                    <button class="btn btn-outline btn-sm" id="resumeBtn" disabled>
                                        <i class="fas fa-play"></i> Resume
                                    </button>
                                    <button class="btn btn-outline btn-sm btn-danger" id="cancelBtn" disabled>
                                        <i class="fas fa-stop"></i> Cancel
                                    </button>
                                    <button class="btn btn-outline btn-sm" id="viewLogBtn">
                                        <i class="fas fa-list"></i> View Log
                                    </button>
                                    <button class="btn btn-outline btn-sm" id="retryFailedBtn">
                                        <i class="fas fa-redo"></i> Retry Failed
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                    <!-- ====== CARD FOOTER ====== -->
                    <div class="section-card-footer">
                        <div class="footer-left">
                            <span id=""></span>
                        </div>
                        <div class="footer-right">
                            <button class="btn btn-outline" id="clearFilesBtn">
                                <i class="fas fa-times"></i> Clear All
                            </button>
                            <button class="btn btn-primary" id="startProcessingBtn">
                                <i class="fas fa-play-circle"></i> Start Processing
                            </button>
                        </div>
                    </div>
                </div>
                <!-- ========== PROCESSED FILES CARD ========== -->
                <div class="section-card">
                    <div class="section-card-header">
                        <div class="section-card-title">
                            <i class="fas fa-check-circle"></i>
                            <span>Processed Files</span>
                        </div>
                        <span class="section-card-badge" style="display: flex; align-items: center; gap: 8px;">
                            <button class="btn-icon" id="toggleFilesList" style="margin-left: auto;">
                                <i class="fas fa-chevron-down"></i>
                            </button>
                        </span>
                    </div>
                    <div class="section-card-content">
                        <div class="processed-list" id="processedList" style="max-height:200px; overflow-y:auto; transition:max-height 0.3s ease;">
                            <div class="empty-state small" style="padding:20px; text-align:center; color:var(--text-secondary);">
                                <i class="fas fa-inbox" style="font-size:24px; display:block; margin-bottom:8px;"></i>
                                <p>No files processed yet</p>
                            </div>
                        </div>
                    </div>
                    <!-- ====== NEW CARD FOOTER ====== -->
                    <div class="section-card-footer">
                        <div class="footer-left">
                            <span id="processedCountFooter">0 files processed</span>
                        </div>
                        <div class="footer-right">
                            <button class="btn btn-primary btn-sm" id="downloadAllBtn">
                                <i class="fas fa-download"></i> Download All
                            </button>
                            <button class="btn btn-outline btn-sm" id="clearProcessedBtn">
                                <i class="fas fa-trash"></i> Clear
                            </button>
                            <span id="processingStatusFooter" style="font-size:0.75rem; color:var(--text-secondary);">Ready</span>
                        </div>
                    </div>
                    <!-- ============================= -->
                </div>

                <!-- Output / Toast -->
                <div class="output-container" id="output" style="margin-top:12px;"></div>
            </div>
        </div>
        `;
    }

    // ------------------------------------------------------------
    //  Event Listeners
    // ------------------------------------------------------------
    attachEventListeners() {
        document.getElementById('fileInput')?.addEventListener('change', () => this.handleFileSelection());

        const dropZone = document.getElementById('fileDropZone');
        if (dropZone) {
            dropZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                dropZone.classList.add('dragover');
            });
            dropZone.addEventListener('dragleave', () => {
                dropZone.classList.remove('dragover');
            });
            dropZone.addEventListener('drop', (e) => {
                e.preventDefault();
                dropZone.classList.remove('dragover');
                if (e.dataTransfer.files.length) {
                    document.getElementById('fileInput').files = e.dataTransfer.files;
                    this.handleFileSelection();
                }
            });
        }

        document.querySelectorAll('input[name="operationType"]').forEach(radio => {
            radio.addEventListener('change', () => this.onOperationTypeChange());
        });

        // Footer buttons
        document.getElementById('clearFilesFooterBtn')?.addEventListener('click', () => this.clearFiles());

        document.getElementById('password')?.addEventListener('input', () => {
            this.checkPasswordStrength(document.getElementById('password').value);
            this.updateStartButton();
        });

        document.getElementById('passwordToggle')?.addEventListener('click', () =>
            this.togglePasswordVisibility('password', 'passwordToggle'));

        document.getElementById('clearFilesBtn')?.addEventListener('click', () => this.clearFiles());
        document.getElementById('startProcessingBtn')?.addEventListener('click', () => this.startProcessing());

        document.getElementById('pauseBtn')?.addEventListener('click', () => this.pauseProcessing());
        document.getElementById('resumeBtn')?.addEventListener('click', () => this.resumeProcessing());
        document.getElementById('cancelBtn')?.addEventListener('click', () => this.cancelProcessing());

        document.getElementById('viewLogBtn')?.addEventListener('click', () => this.viewLog());
        document.getElementById('retryFailedBtn')?.addEventListener('click', () => this.retryFailed());
        document.getElementById('downloadAllBtn')?.addEventListener('click', () => this.downloadAllProcessed());
        document.getElementById('toggleFilesList')?.addEventListener('click', () => this.toggleFilesList());
        document.getElementById('clearProcessedBtn')?.addEventListener('click', () => this.clearProcessed());
    }

    // ------------------------------------------------------------
    //  File & UI Helpers
    // ------------------------------------------------------------
    handleFileSelection() {
        const input = document.getElementById('fileInput');
        const files = Array.from(input.files);
        this.currentFiles = files;
        this.autoSetOperationAndFilter();
        this.updateSelectedFilesUI(this.currentFiles);
        this.updateStartButton();
    }

    autoSetOperationAndFilter() {
        const files = this.currentFiles;
        if (files.length === 0) return;

        const encryptedExts = ['.enc', '.bin'];
        const isEncrypted = (file) => encryptedExts.some(ext => file.name.toLowerCase().endsWith(ext));
        const encryptedFiles = files.filter(isEncrypted);
        const nonEncryptedFiles = files.filter(f => !isEncrypted(f));

        let operation = 'encrypt';
        const input = document.getElementById('fileInput');

        if (encryptedFiles.length === 0) {
            operation = 'encrypt';
        } else if (nonEncryptedFiles.length === 0) {
            operation = 'decrypt';
        } else {
            operation = 'encrypt';
            this.currentFiles = nonEncryptedFiles;
            const dataTransfer = new DataTransfer();
            nonEncryptedFiles.forEach(f => dataTransfer.items.add(f));
            input.files = dataTransfer.files;
            this.showOutput(
                `Mix of encrypted and regular files detected. Removed ${encryptedFiles.length} encrypted file(s) and switched to encrypt mode.`,
                'warning'
            );
        }

        const radio = document.querySelector(`input[name="operationType"][value="${operation}"]`);
        if (radio) {
            radio.checked = true;
            this.onOperationTypeChange();
        }
    }

updateSelectedFilesUI(files) {
    const container = document.getElementById('selectedFilesContainer');
    const list = document.getElementById('selectedFilesList');
    const footerInfo = document.getElementById('selectedFilesFooterInfo');
    const clearBtn = document.getElementById('clearFilesFooterBtn');

    if (files.length === 0) {
        container.style.display = 'none';
        footerInfo.textContent = 'No files selected';
        clearBtn.disabled = true;
        return;
    }

    container.style.display = 'block';
    footerInfo.textContent = `${files.length} file${files.length !== 1 ? 's' : ''} • ${(files.reduce((a, f) => a + f.size, 0) / 1024 / 1024).toFixed(2)} MB`;
    clearBtn.disabled = false;

    list.innerHTML = '';
    files.forEach((file, index) => {
        const item = document.createElement('div');
        item.className = 'selected-file-item';
        item.innerHTML = `
            <div class="selected-file-icon"><i class="fas ${this.getFileIcon(file)}"></i></div>
            <div class="selected-file-info">
                <div class="selected-file-name">${file.name}</div>
                <div class="selected-file-details">
                    <span class="file-type">${this.getFileType(file)}</span>
                    <span class="file-size">${(file.size / 1024 / 1024).toFixed(2)} MB</span>
                </div>
            </div>
            <button class="remove-file-btn" data-index="${index}" title="Remove"><i class="fas fa-times"></i></button>
        `;
        item.querySelector('.remove-file-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            this.removeFileFromList(index);
        });
        list.appendChild(item);
    });
}

    removeFileFromList(index) {
        const input = document.getElementById('fileInput');
        const files = Array.from(input.files);
        if (index >= 0 && index < files.length) {
            files.splice(index, 1);
            const dataTransfer = new DataTransfer();
            files.forEach(f => dataTransfer.items.add(f));
            input.files = dataTransfer.files;
            this.currentFiles = files;
            this.updateSelectedFilesUI(files);
            this.updateStartButton();
            this.showOutput('File removed from list', 'success');
        }
    }

    clearFiles() {
        const input = document.getElementById('fileInput');
        input.value = '';
        this.currentFiles = [];
        this.updateSelectedFilesUI([]);
        this.updateStartButton();
        this.showOutput('All files cleared', 'success');
    }

    getFileIcon(file) {
        const name = file.name.toLowerCase();
        if (name.endsWith('.enc') || name.endsWith('.bin')) return 'fa-file-shield';
        if (name.match(/\.(jpg|jpeg|png|gif|webp|bmp|svg)$/)) return 'fa-file-image';
        if (name.match(/\.(mp4|avi|mov|wmv|flv|webm|mkv)$/)) return 'fa-file-video';
        if (name.match(/\.(mp3|wav|flac|ogg|aac|m4a)$/)) return 'fa-file-audio';
        if (name.match(/\.(pdf)$/)) return 'fa-file-pdf';
        if (name.match(/\.(doc|docx)$/)) return 'fa-file-word';
        if (name.match(/\.(xls|xlsx)$/)) return 'fa-file-excel';
        if (name.match(/\.(ppt|pptx)$/)) return 'fa-file-powerpoint';
        if (name.match(/\.(zip|rar|7z|tar|gz)$/)) return 'fa-file-archive';
        if (name.match(/\.(txt|rtf|md)$/)) return 'fa-file-alt';
        return 'fa-file';
    }

    getFileType(file) {
        const name = file.name.toLowerCase();
        const ext = name.split('.').pop();
        const map = {
            'jpg':'JPEG Image','jpeg':'JPEG Image','png':'PNG Image','gif':'GIF Image',
            'webp':'WebP Image','bmp':'Bitmap','svg':'SVG','mp4':'MP4 Video',
            'avi':'AVI','mov':'MOV','wmv':'WMV','flv':'FLV','webm':'WebM','mkv':'MKV',
            'mp3':'MP3','wav':'WAV','flac':'FLAC','ogg':'OGG','aac':'AAC','m4a':'M4A',
            'pdf':'PDF','doc':'Word','docx':'Word','xls':'Excel','xlsx':'Excel',
            'ppt':'PowerPoint','pptx':'PowerPoint','zip':'ZIP','rar':'RAR','7z':'7-Zip',
            'tar':'TAR','gz':'GZip','txt':'Text','rtf':'Rich Text','md':'Markdown',
            'enc':'Encrypted','bin':'Encrypted'
        };
        return map[ext] || ext.toUpperCase() + ' File';
    }

    onOperationTypeChange() {
        const operation = document.querySelector('input[name="operationType"]:checked').value;
        const req = document.getElementById('passwordRequired');
        if (req) req.textContent = 'Optional';
        this.updateStartButton();
    }

    updateStartButton() {
        const startBtn = document.getElementById('startProcessingBtn');
        if (!startBtn) return;
        const files = this.currentFiles;
        const isValid = files.length > 0;
        startBtn.disabled = !isValid;
        startBtn.style.opacity = isValid ? '1' : '0.6';
    }

    // ------------------------------------------------------------
    //  Core Processing
    // ------------------------------------------------------------
    async startProcessing() {
        const files = this.currentFiles;
        const operation = document.querySelector('input[name="operationType"]:checked').value;
        const password = document.getElementById('password').value;

        if (files.length === 0) {
            this.showOutput('No files to process', 'error');
            return;
        }

        const filesToProcess = operation === 'decrypt'
            ? files.filter(f => f.name.toLowerCase().endsWith('.enc') || f.name.toLowerCase().endsWith('.bin'))
            : files;

        if (operation === 'decrypt' && filesToProcess.length === 0) {
            this.showOutput('No .enc or .bin files found for decryption', 'error');
            return;
        }

        this.batchQueue = filesToProcess.map((file, index) => ({
            id: Date.now() + index,
            file: file,
            operation: operation,
            status: 'pending',
            progress: 0,
            startTime: null,
            endTime: null,
            error: null,
            result: null
        }));

        this.progress = {
            total: this.batchQueue.length,
            processed: 0,
            successful: 0,
            failed: 0,
            startTime: Date.now()
        };

        this.isProcessing = true;
        this.showProgressUI(true);
        this.updateProcessingControls(true);
        this.showOutput(`Starting ${operation} of ${filesToProcess.length} file${filesToProcess.length !== 1 ? 's' : ''}`, 'success');

        await this.processQueue(password);
    }

    async processQueue(password) {
        while (this.batchQueue.length > 0 && this.isProcessing) {
            const item = this.batchQueue[0];
            this.updateCurrentFileDisplay(item);
            try {
                item.status = 'processing';
                item.startTime = Date.now();
                this.updateProgressUI();
                item.result = await this.processFile(item, password);
                item.status = 'success';
                item.endTime = Date.now();
                this.progress.processed++;
                this.progress.successful++;
                this.addToProcessedList(item);
                this.batchQueue.shift();
            } catch (error) {
                item.status = 'failed';
                item.endTime = Date.now();
                item.error = error.message;
                this.progress.processed++;
                this.progress.failed++;
                this.addToProcessedList(item);
                this.batchQueue.shift();
            }
            this.updateProgressUI();
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (this.batchQueue.length === 0 && this.isProcessing) {
            this.processingComplete();
        }
    }

    async processFile(item, password) {
        if (item.operation === 'encrypt') {
            return await this.encryptSingleFile(item.file, password, false);
        } else {
            return await this.decryptSingleFile(item.file, password);
        }
    }

    async encryptSingleFile(file, password, compress = false) {
        let buffer = await file.arrayBuffer();
        let originalSize = buffer.byteLength;
        if (compress) {
            await new Promise(resolve => setTimeout(resolve, 300));
        }
        const encoder = new TextEncoder();
        const filenameBytes = encoder.encode(file.name);
        const nameLen = new Uint8Array(2);
        nameLen[0] = (filenameBytes.length >> 8) & 0xff;
        nameLen[1] = filenameBytes.length & 0xff;

        const payload = new Uint8Array(2 + filenameBytes.length + buffer.byteLength);
        payload.set(nameLen, 0);
        payload.set(filenameBytes, 2);
        payload.set(new Uint8Array(buffer), 2 + filenameBytes.length);

        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const key = await this.deriveKey(password, salt);
        const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, payload);

        const combined = new Uint8Array(salt.byteLength + iv.byteLength + encrypted.byteLength);
        combined.set(salt, 0);
        combined.set(iv, salt.byteLength);
        combined.set(new Uint8Array(encrypted), salt.byteLength + iv.byteLength);

        const encBlob = new Blob([combined], { type: "application/octet-stream" });
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') + '.enc';
        return {
            filename: safeName,
            blob: encBlob,
            originalSize: originalSize,
            encryptedSize: combined.byteLength,
            compression: 'none'
        };
    }

    // ---------- UPDATED decryptSingleFile with auto-detection ----------
    async decryptSingleFile(file, password) {
        const buffer = await file.arrayBuffer();
        const combined = new Uint8Array(buffer);
        if (combined.length < 44) throw new Error('File too small to be valid');

        const salt = combined.slice(0, 16);
        const iv = combined.slice(16, 28);
        const ciphertext = combined.slice(28);

        const tryDecrypt = async (pwd) => {
            const key = await this.deriveKey(pwd, salt);
            const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
            const decView = new Uint8Array(decrypted);
            if (decView.length < 2) throw new Error('Invalid file format');
            const nameLen = (decView[0] << 8) | decView[1];
            if (decView.length < 2 + nameLen) throw new Error('Filename length invalid');
            const decoder = new TextDecoder();
            const originalName = decoder.decode(decView.slice(2, 2 + nameLen));
            const content = decView.slice(2 + nameLen);
            const mime = this.getMimeTypeFromExtension(originalName);
            const blob = new Blob([content], { type: mime });
            return { filename: originalName, blob: blob, originalSize: content.byteLength, encryptedSize: combined.byteLength };
        };

        // If no password provided, only try empty
        if (!password || password.length === 0) {
            try {
                const result = await tryDecrypt('');
                return { ...result, usedPassword: false };
            } catch (e) {
                throw new Error('This file requires a password, but none was provided.');
            }
        }

        // Try with given password first
        try {
            const result = await tryDecrypt(password);
            return { ...result, usedPassword: true };
        } catch (e) {
            // If that fails, try empty (maybe it was encrypted without a password)
            try {
                const result = await tryDecrypt('');
                return { ...result, usedPassword: false };
            } catch (e2) {
                throw new Error('Decryption failed: wrong password or corrupted file.');
            }
        }
    }

    // ------------------------------------------------------------
    //  Progress & UI Updates
    // ------------------------------------------------------------
    showProgressUI(show) {
        const statusIndicator = document.getElementById('statusIndicator');
        const progressSection = document.getElementById('progressSection');
        const resultsSummary = document.getElementById('resultsSummary');
        if (show) {
            if (statusIndicator) statusIndicator.style.display = 'none';
            if (progressSection) progressSection.style.display = 'block';
            if (resultsSummary) resultsSummary.style.display = 'none';
        } else {
            if (statusIndicator) statusIndicator.style.display = 'flex';
            if (progressSection) progressSection.style.display = 'none';
        }
    }

    updateCurrentFileDisplay(item) {
        const info = document.getElementById('currentFileInfo');
        const op = document.getElementById('currentOperation');
        if (info) info.textContent = item.file.name;
        if (op) op.textContent = item.operation === 'encrypt' ? 'Encrypting' : 'Decrypting';

        const interval = setInterval(() => {
            if (item.status !== 'processing') {
                clearInterval(interval);
                this.updateFileProgress(100);
                return;
            }
            const elapsed = Date.now() - item.startTime;
            const fileSizeMB = item.file.size / (1024 * 1024);
            const estimatedTime = Math.max(1000, fileSizeMB * 500);
            const progress = Math.min(95, (elapsed / estimatedTime) * 100);
            item.progress = progress;
            this.updateFileProgress(progress);
        }, 100);
    }

    updateFileProgress(percent) {
        const bar = document.getElementById('fileProgress');
        const txt = document.getElementById('filePercent');
        if (bar) bar.style.width = `${percent}%`;
        if (txt) txt.textContent = `${Math.round(percent)}%`;
    }

    updateProgressUI() {
        const total = this.progress.total;
        const processed = this.progress.processed;
        const successful = this.progress.successful;
        const failed = this.progress.failed;

        const percent = total > 0 ? (processed / total) * 100 : 0;
        const overallProgress = document.getElementById('overallProgress');
        const overallPercent = document.getElementById('overallPercent');
        const progressStats = document.getElementById('progressStats');
        if (overallProgress) overallProgress.style.width = `${percent}%`;
        if (overallPercent) overallPercent.textContent = `${Math.round(percent)}%`;
        if (progressStats) progressStats.textContent = `${processed}/${total} files`;

        if (this.progress.startTime) {
            const elapsed = Math.floor((Date.now() - this.progress.startTime) / 1000);
            const timeElapsed = document.getElementById('timeElapsed');
            if (timeElapsed) timeElapsed.textContent = `${elapsed}s`;
        }

        if (this.progress.startTime && processed > 0) {
            const elapsed = (Date.now() - this.progress.startTime) / 1000;
            const totalSizeMB = this.currentFiles.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024);
            const processedSizeMB = totalSizeMB * (processed / total);
            const speed = processedSizeMB / elapsed;
            const speedStats = document.getElementById('speedStats');
            if (speedStats) speedStats.textContent = `${speed.toFixed(1)} MB/s`;
        }

        document.getElementById('successCount').textContent = successful;
        document.getElementById('failedCount').textContent = failed;
        document.getElementById('processingCount').textContent = this.batchQueue.filter(item => item.status === 'processing').length;
        document.getElementById('remainingCount').textContent = total - processed;
    }

    // ---------- UPDATED addToProcessedList with password badge ----------
    addToProcessedList(item) {
        const list = document.getElementById('processedList');
        if (!list) return;
        const empty = list.querySelector('.empty-state');
        if (empty) empty.remove();

        const fullFileName = item.file.name;
        const shortFileName = this.truncateFileName(fullFileName, 30);
        let resultInfo = '';
        let passwordBadge = '';
        if (item.status === 'success' && item.result) {
            const resultFileName = this.truncateFileName(item.result.filename, 25);
            resultInfo = `→ ${resultFileName}`;
            if (item.operation === 'decrypt' && item.result.usedPassword !== undefined) {
                const usedPwd = item.result.usedPassword;
                passwordBadge = `<span class="password-badge ${usedPwd ? 'with-pwd' : 'without-pwd'}">
                    ${usedPwd ? 'Password' : 'No Password'}
                </span>`;
            }
        } else if (item.status === 'failed') {
            resultInfo = `<span class="error-msg">${item.error || 'Failed'}</span>`;
        }

        const itemElement = document.createElement('div');
        itemElement.className = `processed-item ${item.status}`;
        itemElement.innerHTML = `
            <div class="processed-icon">
                <i class="fas ${item.status === 'success' ? 'fa-check-circle' : 'fa-times-circle'}"></i>
            </div>
            <div class="processed-details">
                <div class="processed-filename" title="${fullFileName}">${shortFileName}</div>
                <div class="processed-info">${resultInfo} ${passwordBadge}</div>
            </div>
        `;

        const countFooter = document.getElementById('processedCountFooter');
        if (countFooter) {
            const total = this.progress.successful + this.progress.failed;
            countFooter.textContent = `${total} files processed (${this.progress.successful} successful, ${this.progress.failed} failed)`;
        }

        if (item.status === 'success' && item.result) {
            const downloadBtn = document.createElement('button');
            downloadBtn.className = 'processed-download mobile-friendly-download';
            downloadBtn.innerHTML = '<i class="fas fa-download"></i>';
            downloadBtn.title = 'Download ' + item.result.filename;
            downloadBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.autoDownload(item.result.blob, item.result.filename);
            });
            itemElement.querySelector('.processed-details').appendChild(downloadBtn);
        }

        list.prepend(itemElement);
    }

    truncateFileName(filename, maxLength = 40) {
        if (filename.length <= maxLength) return filename;
        const ext = filename.split('.').pop();
        const nameWithoutExt = filename.slice(0, filename.lastIndexOf('.'));
        const maxNameLength = maxLength - ext.length - 4;
        if (maxNameLength <= 3) return filename.substring(0, maxLength - 3) + '...';
        const start = nameWithoutExt.substring(0, maxNameLength / 2);
        const end = nameWithoutExt.substring(nameWithoutExt.length - maxNameLength / 2);
        return `${start}...${end}.${ext}`;
    }

    processingComplete() {
        this.isProcessing = false;
        document.getElementById('resultsSummary').style.display = 'block';
        this.updateProcessingControls(false);

        const message = this.progress.failed === 0
            ? `Successfully processed ${this.progress.successful} file${this.progress.successful !== 1 ? 's' : ''}`
            : `Processed ${this.progress.successful} files successfully, ${this.progress.failed} failed`;
        this.showOutput(message, this.progress.failed === 0 ? 'success' : 'warning');
    }

    updateProcessingControls(processing) {
        const startBtn = document.getElementById('startProcessingBtn');
        const clearBtn = document.getElementById('clearFilesBtn');
        const pauseBtn = document.getElementById('pauseBtn');
        const resumeBtn = document.getElementById('resumeBtn');
        const cancelBtn = document.getElementById('cancelBtn');

        if (processing) {
            if (startBtn) startBtn.disabled = true;
            if (clearBtn) clearBtn.disabled = true;
            if (pauseBtn) pauseBtn.disabled = false;
            if (resumeBtn) resumeBtn.disabled = true;
            if (cancelBtn) cancelBtn.disabled = false;
        } else {
            if (startBtn) startBtn.disabled = this.currentFiles.length === 0;
            if (clearBtn) clearBtn.disabled = this.currentFiles.length === 0;
            if (pauseBtn) pauseBtn.disabled = true;
            if (resumeBtn) resumeBtn.disabled = true;
            if (cancelBtn) cancelBtn.disabled = true;
        }
    }

    pauseProcessing() {
        this.isProcessing = false;
        document.getElementById('pauseBtn').disabled = true;
        document.getElementById('resumeBtn').disabled = false;
        this.showOutput('Processing paused', 'warning');
    }

    resumeProcessing() {
        this.isProcessing = true;
        document.getElementById('pauseBtn').disabled = false;
        document.getElementById('resumeBtn').disabled = true;
        const password = document.getElementById('password').value;
        this.processQueue(password);
        this.showOutput('Processing resumed', 'success');
    }

    cancelProcessing() {
        this.isProcessing = false;
        this.batchQueue = [];
        this.updateProcessingControls(false);
        this.showProgressUI(false);
        this.showOutput('Processing cancelled', 'error');
    }

    viewLog() {
        const items = Array.from(document.querySelectorAll('.processed-item'));
        const log = items.map(item => {
            const filename = item.querySelector('.processed-filename')?.textContent || '';
            const status = item.classList.contains('success') ? 'SUCCESS' : 'FAILED';
            const info = item.querySelector('.processed-info')?.textContent || '';
            return `${status}: ${filename} - ${info}`;
        }).join('\n');
        const blob = new Blob([log], { type: 'text/plain' });
        this.autoDownload(blob, 'encryption-log.txt');
    }

    retryFailed() {
        const failed = this.progress.failed;
        if (failed > 0) {
            this.showOutput(`Retry functionality would process ${failed} failed files`, 'info');
        }
    }

    downloadAllProcessed() {
        const successItems = this.batchQueue.filter(item => item.status === 'success' && item.result);
        if (successItems.length === 0) {
            this.showOutput('No successful files to download', 'warning');
            return;
        }
        if (successItems.length === 1) {
            const item = successItems[0];
            this.autoDownload(item.result.blob, item.result.filename);
            return;
        }
        const zipContent = successItems.map(item =>
            `${item.result.filename} (${(item.result.blob.size / 1024 / 1024).toFixed(2)} MB)`
        ).join('\n');
        const zipBlob = new Blob([`Processed Files:\n\n${zipContent}`], { type: 'text/plain' });
        this.autoDownload(zipBlob, `encrypted-files-${Date.now()}.txt`);
    }

    toggleFilesList() {
        const list = document.getElementById('processedList');
        const toggleBtn = document.getElementById('toggleFilesList');
        const icon = toggleBtn.querySelector('i');
        if (list.classList.contains('collapsed')) {
            list.classList.remove('collapsed');
            icon.className = 'fas fa-chevron-down';
        } else {
            list.classList.add('collapsed');
            icon.className = 'fas fa-chevron-up';
        }
    }

    // ------------------------------------------------------------
    //  Password Strength & Visibility
    // ------------------------------------------------------------
    checkPasswordStrength(password) {
        if (!password || password.length === 0) {
            this.resetPasswordStrength();
            return;
        }
        let score = 0;
        if (password.length >= 8) score++;
        if (password.length >= 12) score++;
        if (/[A-Z]/.test(password)) score++;
        if (/[0-9]/.test(password)) score++;
        if (/[^A-Za-z0-9]/.test(password)) score++;

        const bar = document.getElementById("passwordBar");
        const txt = document.getElementById("strengthText");
        const colors = ["#ef4444", "#f97316", "#f59e0b", "#22c55e", "#16a34a"];
        const messages = ["Very Weak", "Weak", "Fair", "Good", "Strong"];

        if (bar && txt) {
            const width = Math.min(100, (score / 5) * 100);
            bar.style.width = width + "%";
            bar.style.background = colors[score - 1] || "#ef4444";
            txt.textContent = messages[score - 1] || "Very Weak";
            txt.style.color = colors[score - 1] || "#ef4444";
        }
    }

    resetPasswordStrength() {
        const bar = document.getElementById("passwordBar");
        const txt = document.getElementById("strengthText");
        if (bar && txt) {
            bar.style.width = "0%";
            txt.textContent = "No password (optional)";
            txt.style.color = "var(--text-secondary)";
        }
    }

    togglePasswordVisibility(inputId, toggleId) {
        const input = document.getElementById(inputId);
        const toggle = document.getElementById(toggleId);
        if (!input || !toggle) return;
        const isPassword = input.type === 'password';
        input.type = isPassword ? 'text' : 'password';
        const icon = toggle.querySelector('i');
        if (icon) icon.className = isPassword ? 'fas fa-eye-slash' : 'fas fa-eye';
    }

    // ------------------------------------------------------------
    //  Cryptographic Helpers
    // ------------------------------------------------------------
    async deriveKey(password, salt) {
        const enc = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
            "raw",
            enc.encode(password),
            "PBKDF2",
            false,
            ["deriveBits", "deriveKey"]
        );
        return crypto.subtle.deriveKey(
            { name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" },
            keyMaterial,
            { name: "AES-GCM", length: 256 },
            true,
            ["encrypt", "decrypt"]
        );
    }

    getMimeTypeFromExtension(filename) {
        const ext = (filename.split('.').pop() || '').toLowerCase();
        const map = {
            'jpg':'image/jpeg','jpeg':'image/jpeg','png':'image/png','gif':'image/gif',
            'webp':'image/webp','bmp':'image/bmp','mp4':'video/mp4','webm':'video/webm',
            'mov':'video/quicktime','avi':'video/x-msvideo','mkv':'video/x-matroska',
            'mp3':'audio/mpeg','wav':'audio/wav','flac':'audio/flac','ogg':'audio/ogg',
            'aac':'audio/aac','m4a':'audio/mp4','pdf':'application/pdf','zip':'application/zip',
            'rar':'application/vnd.rar','7z':'application/x-7z-compressed',
            'doc':'application/msword','docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'xls':'application/vnd.ms-excel','xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'ppt':'application/vnd.ms-powerpoint','pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'txt':'text/plain','rtf':'application/rtf','md':'text/markdown','json':'application/json','csv':'text/csv'
        };
        return map[ext] || 'application/octet-stream';
    }

    clearProcessed() {
        const list = document.getElementById('processedList');
        if (list) {
            list.innerHTML = `
                <div class="empty-state small" style="padding:20px; text-align:center; color:var(--text-secondary);">
                    <i class="fas fa-inbox" style="font-size:24px; display:block; margin-bottom:8px;"></i>
                    <p>No files processed yet</p>
                </div>
            `;
        }

        document.getElementById('successCount').textContent = '0';
        document.getElementById('failedCount').textContent = '0';
        document.getElementById('processingCount').textContent = '0';
        document.getElementById('remainingCount').textContent = '0';
        document.getElementById('overallPercent').textContent = '0%';
        document.getElementById('filePercent').textContent = '0%';
        document.getElementById('fileProgress').style.width = '0%';
        document.getElementById('progressStats').textContent = '0/0 files';
        document.getElementById('speedStats').textContent = '0 MB/s';
        document.getElementById('timeElapsed').textContent = '0s';

        this.progress = {
            total: 0,
            processed: 0,
            successful: 0,
            failed: 0,
            startTime: null
        };

        this.showOutput('Processed list cleared', 'info');
    }

    // ------------------------------------------------------------
    //  Download Helper
    // ------------------------------------------------------------
    autoDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);
    }

    // ------------------------------------------------------------
    //  Output / Toast
    // ------------------------------------------------------------
    showOutput(message, type) {
        const output = document.getElementById('output');
        if (!output) return;
        const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
        const alertClass = `alert alert-${type}`;
        output.innerHTML = `
            <div class="${alertClass}">
                <i class="fas ${icons[type] || icons.info}"></i>
                <span>${message}</span>
                <button class="alert-close" onclick="this.parentElement.remove()">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `;
        if (type === 'success') {
            setTimeout(() => { if (output.firstChild) output.firstChild.remove(); }, 5000);
        }
    }
}

// Initialize module globally
let zipperModule;

document.addEventListener('DOMContentLoaded', function() {
    zipperModule = new ZipperModule();
    window.zipperModule = zipperModule;
});