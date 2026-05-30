import { FormatUtils } from '../core/FormatUtils.js';
import { Plugin } from '../core/Plugin.js';

interface ImageUploadResult {
  url: string;
  id?: string;
}

interface ImageElements {
  uploadZone?: HTMLElement;
  fileInput?: HTMLInputElement;
  previewSection?: HTMLElement;
  previewImage?: HTMLImageElement;
  uploadProgress?: HTMLElement;
  progressFill?: HTMLElement;
  progressText?: HTMLElement;
  insertBtn?: HTMLButtonElement;
  uploadWidth?: HTMLInputElement;
  uploadHeight?: HTMLInputElement;
  uploadRatio?: HTMLInputElement;
  uploadAlt?: HTMLInputElement;
  editPreviewImage?: HTMLImageElement;
  editWidth?: HTMLInputElement;
  editHeight?: HTMLInputElement;
  editRatio?: HTMLInputElement;
  editAlt?: HTMLInputElement;
  editTextWrap?: HTMLInputElement;
}

export default class ImageManager extends Plugin {
  private currentFile: File | null = null;
  private editingImage: HTMLImageElement | null = null;
  private aspectRatio = 1;
  private savedRange: Range | null = null;
  private uploadModal: HTMLDialogElement | null = null;
  private editModal: HTMLDialogElement | null = null;
  private contextMenu: HTMLElement | null = null;
  private elements: ImageElements = {};
  private readonly allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  private readonly maxFileSize = 10 * 1024 * 1024;

  getName(): string {
    return 'ImageManager';
  }

  init(): void {
    this.editor.toolbar.addButton({
      name: 'image',
      title: this.t('toolbar.image', 'Image'),
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-4.2-4.2a2 2 0 0 0-2.8 0L6 19"/><path d="M13 14l-2-2.2a2 2 0 0 0-2.9 0L3 17"/></svg>',
      action: () => this.showUploadModal()
    });

    this.createModals();
    this.cacheElements();
    this.bindEvents();
  }

  private t(key: string, fallback: string): string {
    return this.editor.t(key, fallback);
  }

  private saveSelection(): void {
    const selection = (this.editor.root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() || window.getSelection();
    if (selection && selection.rangeCount > 0) {
      this.savedRange = selection.getRangeAt(0).cloneRange();
    }
  }

  private restoreSelection(): void {
    this.editor.editorArea.focus();
    if (!this.savedRange) return;
    const selection = (this.editor.root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() || window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(this.savedRange.cloneRange());
  }

  private createModals(): void {
    const uploadDialog = document.createElement('dialog');
    uploadDialog.className = 'lp-modal lp-modal--image lp-image-upload-dialog';
    uploadDialog.innerHTML = this.getUploadModalTemplate();
    this.editor.root.appendChild(uploadDialog);
    this.uploadModal = uploadDialog;

    const editDialog = document.createElement('dialog');
    editDialog.className = 'lp-modal lp-modal--image lp-image-edit-dialog';
    editDialog.innerHTML = this.getEditModalTemplate();
    this.editor.root.appendChild(editDialog);
    this.editModal = editDialog;
  }

  private getUploadModalTemplate(): string {
    return `
      <div class="lp-image-modal">
        <div class="lp-image-modal__header">
          <h3 class="lp-image-modal__title">${this.t('image.uploadTitle', 'Upload image')}</h3>
          <button class="lp-image-modal__close" type="button" data-action="close-upload" aria-label="${this.t('dialogs.cancel', 'Cancel')}">×</button>
        </div>
        <div class="lp-image-modal__body">
          <div class="lp-image-upload-zone" data-element="upload-zone">
            <div class="lp-image-upload-zone__icon">📷</div>
            <p class="lp-image-upload-zone__text">
              ${this.t('image.dropText', 'Drag an image here or')}
              <button type="button" class="lp-image-link-btn" data-action="select-file">${this.t('image.selectFile', 'choose file')}</button>
            </p>
            <input type="file" data-element="file-input" accept="image/*" hidden>
            <div class="lp-image-upload-zone__hint">JPEG, PNG, GIF, WebP · max 10MB</div>
          </div>

          <div class="lp-image-preview-section" data-element="preview-section" hidden>
            <div class="lp-image-preview-wrap">
              <img data-element="preview-image" src="" class="lp-image-preview" alt="">
            </div>
            <div class="lp-image-settings">
              ${this.getSizeControlsTemplate('upload')}
              ${this.getExtraControlsTemplate('upload')}
            </div>
          </div>

          <div class="lp-image-upload-progress" data-element="upload-progress" hidden>
            <div class="lp-image-progress-bar"><div class="lp-image-progress-fill" data-element="progress-fill"></div></div>
            <div class="lp-image-progress-text" data-element="progress-text">${this.t('image.uploading', 'Uploading...')}</div>
          </div>
        </div>
        <div class="lp-image-modal__footer">
          <button type="button" class="lp-btn" data-action="close-upload">${this.t('dialogs.cancel', 'Cancel')}</button>
          <button type="button" class="lp-btn lp-btn--primary" data-element="insert-btn" data-action="insert-image" disabled>${this.t('dialogs.insert', 'Insert')}</button>
        </div>
      </div>`;
  }

  private getEditModalTemplate(): string {
    return `
      <div class="lp-image-modal">
        <div class="lp-image-modal__header">
          <h3 class="lp-image-modal__title">${this.t('image.editTitle', 'Edit image')}</h3>
          <button class="lp-image-modal__close" type="button" data-action="close-edit" aria-label="${this.t('dialogs.cancel', 'Cancel')}">×</button>
        </div>
        <div class="lp-image-modal__body">
          <div class="lp-image-preview-wrap">
            <img data-element="edit-preview-image" src="" class="lp-image-preview" alt="">
          </div>
          <div class="lp-image-settings">
            ${this.getAlignControlsTemplate()}
            ${this.getTextWrapControlTemplate()}
            ${this.getSizeControlsTemplate('edit')}
            ${this.getExtraControlsTemplate('edit')}
          </div>
        </div>
        <div class="lp-image-modal__footer">
          <button type="button" class="lp-btn" data-action="close-edit">${this.t('dialogs.cancel', 'Cancel')}</button>
          <button type="button" class="lp-btn lp-btn--primary" data-action="save-edit">${this.t('dialogs.save', 'Save')}</button>
        </div>
      </div>`;
  }

  private getAlignControlsTemplate(): string {
    return `
      <div class="lp-image-setting-group">
        <label class="lp-image-setting-label">${this.t('image.align', 'Alignment')}</label>
        <div class="lp-image-align-controls">
          <button type="button" data-align="left" class="lp-image-align-btn">⬅️ ${this.t('image.alignLeft', 'Left')}</button>
          <button type="button" data-align="center" class="lp-image-align-btn">↔️ ${this.t('image.alignCenter', 'Center')}</button>
          <button type="button" data-align="right" class="lp-image-align-btn">➡️ ${this.t('image.alignRight', 'Right')}</button>
        </div>
      </div>`;
  }

  private getTextWrapControlTemplate(): string {
    return `
      <div class="lp-image-setting-group">
        <label class="lp-image-setting-label">${this.t('image.textWrap', 'Text wrap')}</label>
        <label class="lp-image-checkbox-label">
          <input type="checkbox" data-element="edit-text-wrap" checked>
          <span>${this.t('image.textWrapEnabled', 'Enable text wrap')}</span>
        </label>
      </div>`;
  }

  private getSizeControlsTemplate(prefix: 'upload' | 'edit'): string {
    return `
      <div class="lp-image-setting-group">
        <label class="lp-image-setting-label">${this.t('image.size', 'Size')}</label>
        <div class="lp-image-size-controls">
          <input type="number" data-element="${prefix}-width" placeholder="W" class="lp-image-size-input">
          <span>×</span>
          <input type="number" data-element="${prefix}-height" placeholder="H" class="lp-image-size-input">
          <label class="lp-image-ratio-label"><input type="checkbox" data-element="${prefix}-ratio-checkbox" checked> ${this.t('image.keepRatio', 'Keep ratio')}</label>
        </div>
        <div class="lp-image-size-presets">
          <button type="button" class="lp-image-preset-btn" data-size="small" data-target="${prefix}">Small</button>
          <button type="button" class="lp-image-preset-btn" data-size="medium" data-target="${prefix}">Medium</button>
          <button type="button" class="lp-image-preset-btn" data-size="large" data-target="${prefix}">Large</button>
          <button type="button" class="lp-image-preset-btn" data-size="original" data-target="${prefix}">Original</button>
        </div>
      </div>`;
  }

  private getExtraControlsTemplate(prefix: 'upload' | 'edit'): string {
    return `
      <div class="lp-image-setting-group">
        <input type="text" data-element="${prefix}-alt" placeholder="${this.t('image.altPlaceholder', 'Alt text') }" class="lp-image-text-input">
      </div>`;
  }

  private cacheElements(): void {
    const query = <T extends HTMLElement>(root: ParentNode | null, selector: string): T | undefined => (root?.querySelector(selector) as T | null) || undefined;

    this.elements.uploadZone = query(this.uploadModal, '[data-element="upload-zone"]');
    this.elements.fileInput = query<HTMLInputElement>(this.uploadModal, '[data-element="file-input"]');
    this.elements.previewSection = query(this.uploadModal, '[data-element="preview-section"]');
    this.elements.previewImage = query<HTMLImageElement>(this.uploadModal, '[data-element="preview-image"]');
    this.elements.uploadProgress = query(this.uploadModal, '[data-element="upload-progress"]');
    this.elements.progressFill = query(this.uploadModal, '[data-element="progress-fill"]');
    this.elements.progressText = query(this.uploadModal, '[data-element="progress-text"]');
    this.elements.insertBtn = query<HTMLButtonElement>(this.uploadModal, '[data-element="insert-btn"]');
    this.elements.uploadWidth = query<HTMLInputElement>(this.uploadModal, '[data-element="upload-width"]');
    this.elements.uploadHeight = query<HTMLInputElement>(this.uploadModal, '[data-element="upload-height"]');
    this.elements.uploadRatio = query<HTMLInputElement>(this.uploadModal, '[data-element="upload-ratio-checkbox"]');
    this.elements.uploadAlt = query<HTMLInputElement>(this.uploadModal, '[data-element="upload-alt"]');

    this.elements.editPreviewImage = query<HTMLImageElement>(this.editModal, '[data-element="edit-preview-image"]');
    this.elements.editWidth = query<HTMLInputElement>(this.editModal, '[data-element="edit-width"]');
    this.elements.editHeight = query<HTMLInputElement>(this.editModal, '[data-element="edit-height"]');
    this.elements.editRatio = query<HTMLInputElement>(this.editModal, '[data-element="edit-ratio-checkbox"]');
    this.elements.editAlt = query<HTMLInputElement>(this.editModal, '[data-element="edit-alt"]');
    this.elements.editTextWrap = query<HTMLInputElement>(this.editModal, '[data-element="edit-text-wrap"]');
  }

  private bindEvents(): void {
    this.uploadModal?.addEventListener('click', (event) => this.handleUploadClick(event));
    this.uploadModal?.addEventListener('change', (event) => this.handleUploadChange(event));
    this.uploadModal?.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.classList.contains('lp-image-size-input')) this.handleSizeInput(target, 'upload');
    });

    this.editModal?.addEventListener('click', (event) => this.handleEditClick(event));
    this.editModal?.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.classList.contains('lp-image-size-input')) {
        this.handleSizeInput(target, 'edit');
        this.updateEditPreview();
      }
    });

    const zone = this.elements.uploadZone;
    if (zone) {
      zone.addEventListener('dragover', (event) => {
        event.preventDefault();
        zone.classList.add('is-dragover');
      });
      zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
      zone.addEventListener('drop', (event) => {
        event.preventDefault();
        zone.classList.remove('is-dragover');
        const droppedFile = event.dataTransfer?.files.item(0);
        if (droppedFile) this.processFile(droppedFile);
      });
    }

    this.editor.editorArea.addEventListener('contextmenu', (event) => {
      const img = (event.target as HTMLElement | null)?.closest('img.lp-image') as HTMLImageElement | null;
      if (!img) return;
      event.preventDefault();
      event.stopPropagation();
      this.openImageContextMenu(event, img);
    });

    this.editor.editorArea.addEventListener('dblclick', (event) => {
      const img = (event.target as HTMLElement | null)?.closest('img.lp-image') as HTMLImageElement | null;
      if (img) this.openEditModal(img);
    });
  }

  private showUploadModal(): void {
    this.saveSelection();
    this.resetUpload();
    if (this.uploadModal?.showModal) this.uploadModal.showModal();
    else this.uploadModal?.setAttribute('open', '');
  }

  private closeUploadModal(): void {
    if (this.uploadModal?.open) this.uploadModal.close();
    else this.uploadModal?.removeAttribute('open');
  }

  private closeEditModal(): void {
    if (this.editModal?.open) this.editModal.close();
    else this.editModal?.removeAttribute('open');
  }

  private handleUploadClick(event: Event): void {
    const target = event.target as HTMLElement;
    const action = target.dataset.action;
    const sizePreset = target.dataset.size;

    if (action === 'close-upload') this.closeUploadModal();
    if (action === 'select-file') this.elements.fileInput?.click();
    if (action === 'insert-image') void this.uploadAndInsertImage();

    if (sizePreset && target.dataset.target === 'upload') this.applySizePreset(sizePreset, 'upload');
  }

  private handleUploadChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    const selectedFile = target.files?.item(0);
    if (target === this.elements.fileInput && selectedFile) this.processFile(selectedFile);
  }

  private handleEditClick(event: Event): void {
    const target = event.target as HTMLElement;
    const action = target.dataset.action;
    const sizePreset = target.dataset.size;
    const align = target.dataset.align;

    if (align) this.setAlignmentUI(align);
    if (action === 'close-edit') this.closeEditModal();
    if (action === 'save-edit') this.saveEdit();
    if (sizePreset && target.dataset.target === 'edit') {
      this.applySizePreset(sizePreset, 'edit');
      this.updateEditPreview();
    }
  }

  private validateFile(file: File): boolean {
    if (!this.allowedTypes.includes(file.type)) {
      window.alert(this.t('image.unsupportedType', 'Unsupported file type. Allowed: JPEG, PNG, GIF, WebP.'));
      return false;
    }
    if (file.size > this.maxFileSize) {
      window.alert(this.t('image.tooLarge', 'File is too large. Max 10MB.'));
      return false;
    }
    return true;
  }

  private processFile(file: File): void {
    if (!this.validateFile(file)) return;
    this.currentFile = file;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (!this.elements.previewImage || !this.elements.uploadZone || !this.elements.previewSection) return;
      this.elements.uploadZone.hidden = true;
      this.elements.previewSection.hidden = false;
      this.elements.previewImage.src = String(event.target?.result || '');
      if (this.elements.insertBtn) this.elements.insertBtn.disabled = false;

      this.elements.previewImage.onload = () => {
        const natW = this.elements.previewImage?.naturalWidth || 800;
        const natH = this.elements.previewImage?.naturalHeight || 600;
        this.aspectRatio = natW / Math.max(1, natH);
        const initW = Math.min(natW, 800);
        const initH = Math.round(initW / this.aspectRatio);
        if (this.elements.uploadWidth) this.elements.uploadWidth.value = String(initW);
        if (this.elements.uploadHeight) this.elements.uploadHeight.value = String(initH);
      };
    };
    reader.readAsDataURL(file);
  }

  private handleSizeInput(input: HTMLInputElement, prefix: 'upload' | 'edit'): void {
    const ratioCheckbox = prefix === 'upload' ? this.elements.uploadRatio : this.elements.editRatio;
    if (!ratioCheckbox?.checked || !this.aspectRatio) return;

    const elementKey = input.dataset.element || '';
    const isWidth = elementKey.includes('width');
    const value = parseInt(input.value, 10);
    if (!value) return;

    const otherInput = isWidth
      ? (prefix === 'upload' ? this.elements.uploadHeight : this.elements.editHeight)
      : (prefix === 'upload' ? this.elements.uploadWidth : this.elements.editWidth);

    if (!otherInput) return;
    otherInput.value = String(isWidth ? Math.round(value / this.aspectRatio) : Math.round(value * this.aspectRatio));
  }

  private applySizePreset(size: string, prefix: 'upload' | 'edit'): void {
    const img = prefix === 'upload' ? this.elements.previewImage : this.editingImage;
    const natW = img?.naturalWidth || 1000;
    const widths: Record<string, number> = { small: 300, medium: 600, large: 900, original: natW };
    const width = widths[size] || 0;
    if (!width) return;

    const height = Math.round(width / this.aspectRatio);
    const widthInput = prefix === 'upload' ? this.elements.uploadWidth : this.elements.editWidth;
    const heightInput = prefix === 'upload' ? this.elements.uploadHeight : this.elements.editHeight;
    if (widthInput) widthInput.value = String(width);
    if (heightInput) heightInput.value = String(height);
  }

  private async uploadAndInsertImage(): Promise<void> {
    if (!this.currentFile) return;
    if (this.elements.uploadProgress) this.elements.uploadProgress.hidden = false;
    if (this.elements.insertBtn) this.elements.insertBtn.disabled = true;

    try {
      const result = await this.uploadFileXHR(this.currentFile);
      this.closeUploadModal();
      this.restoreSelection();
      this.insertImageToEditor(result.url, result.id);
      this.resetUpload();
    } catch (error) {
      window.alert(`${this.t('image.uploadError', 'Upload error')}: ${String(error)}`);
      console.error(error);
    } finally {
      if (this.elements.uploadProgress) this.elements.uploadProgress.hidden = true;
      if (this.elements.insertBtn) this.elements.insertBtn.disabled = false;
    }
  }

  private uploadFileXHR(file: File): Promise<ImageUploadResult> {
    return new Promise((resolve, reject) => {
      const endpoint = this.editor.options.imageUploadPath || './upload-image.php';
      const formData = new FormData();
      formData.append('image', file);
      formData.append('documentId', String(this.editor.options.documentId ?? ''));
      formData.append('userId', String(this.editor.options.userId ?? ''));

      const xhr = new XMLHttpRequest();
      xhr.open('POST', endpoint, true);
      xhr.setRequestHeader('Accept', 'application/json');

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) this.updateProgress(Math.round((event.loaded / event.total) * 100));
      };

      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(`HTTP ${xhr.status}`);
          return;
        }

        try {
          const json = JSON.parse(xhr.responseText || '{}') as { success?: boolean; url?: string; link?: string; id?: string; data?: { url?: string; id?: string }; error?: string };
          const finalUrl = json.url || json.link || json.data?.url;
          const id = json.id || json.data?.id;
          if (json.success === false) reject(json.error || 'Upload failed');
          else if (finalUrl) resolve({ url: finalUrl, id });
          else reject('No URL in upload response');
        } catch {
          reject(`Invalid JSON response: ${(xhr.responseText || '').replace(/\s+/g, ' ').slice(0, 180)}`);
        }
      };

      xhr.onerror = () => reject('Network connection error');
      xhr.send(formData);
    });
  }

  private updateProgress(percent: number): void {
    if (this.elements.progressFill) this.elements.progressFill.style.width = `${percent}%`;
    if (this.elements.progressText) this.elements.progressText.textContent = `${this.t('image.uploading', 'Uploading...')} ${percent}%`;
  }

  private insertImageToEditor(url: string, id?: string): void {
    const img = document.createElement('img');
    img.src = url;
    img.className = 'lp-image';
    img.alt = this.elements.uploadAlt?.value || '';
    if (id) img.dataset.imageId = id;
    this.applyStylesToImage(img, this.elements.uploadWidth?.value, this.elements.uploadHeight?.value, 'left', true);
    FormatUtils.insertNode(this.editor.root, this.editor.editorArea, img);
    this.editor.emitEditorInput({ reason: 'image-inserted' });
  }

  private resetUpload(): void {
    this.currentFile = null;
    if (this.elements.uploadZone) this.elements.uploadZone.hidden = false;
    if (this.elements.previewSection) this.elements.previewSection.hidden = true;
    if (this.elements.fileInput) this.elements.fileInput.value = '';
    if (this.elements.progressFill) this.elements.progressFill.style.width = '0%';
    if (this.elements.insertBtn) this.elements.insertBtn.disabled = true;
  }

  private openImageContextMenu(event: MouseEvent, img: HTMLImageElement): void {
    this.contextMenu?.remove();
    const menu = document.createElement('div');
    menu.className = 'lp-image-context-menu';
    menu.style.left = `${event.clientX}px`;
    menu.style.top = `${event.clientY}px`;
    menu.innerHTML = `
      <button type="button" data-action="edit">✏️ ${this.t('image.edit', 'Edit')}</button>
      <button type="button" data-action="remove">🗑️ ${this.t('dialogs.remove', 'Remove')}</button>
    `;
    this.editor.root.appendChild(menu);
    this.contextMenu = menu;

    const close = () => {
      menu.remove();
      if (this.contextMenu === menu) this.contextMenu = null;
    };

    menu.addEventListener('click', (clickEvent) => {
      const action = (clickEvent.target as HTMLElement).closest('button')?.dataset.action;
      if (action === 'remove') {
        img.remove();
        this.editor.emitEditorInput({ reason: 'image-removed' });
      }
      if (action === 'edit') this.openEditModal(img);
      close();
    });

    setTimeout(() => document.addEventListener('click', close, { once: true }), 10);
  }

  private openEditModal(img: HTMLImageElement): void {
    this.editingImage = img;
    if (this.elements.editPreviewImage) this.elements.editPreviewImage.src = img.src;

    const width = parseInt(img.style.width, 10) || img.width || img.naturalWidth || 600;
    const height = parseInt(img.style.height, 10) || img.height || img.naturalHeight || Math.round(width * 0.75);
    if (this.elements.editWidth) this.elements.editWidth.value = String(width);
    if (this.elements.editHeight) this.elements.editHeight.value = String(height);
    if (this.elements.editAlt) this.elements.editAlt.value = img.alt;

    const align = img.getAttribute('data-align') || 'left';
    const wrap = img.getAttribute('data-text-wrap') !== 'false';
    this.setAlignmentUI(align);
    if (this.elements.editTextWrap) this.elements.editTextWrap.checked = wrap;
    this.aspectRatio = (img.naturalWidth || width) / Math.max(1, img.naturalHeight || height);

    if (this.editModal?.showModal) this.editModal.showModal();
    else this.editModal?.setAttribute('open', '');
  }

  private updateEditPreview(): void {
    if (!this.elements.editPreviewImage) return;
    const width = this.elements.editWidth?.value;
    const height = this.elements.editHeight?.value;
    this.elements.editPreviewImage.style.width = width ? `${width}px` : '';
    this.elements.editPreviewImage.style.height = height ? `${height}px` : '';
  }

  private setAlignmentUI(align: string): void {
    this.editModal?.querySelectorAll('.lp-image-align-btn').forEach((button) => button.classList.remove('active'));
    this.editModal?.querySelector(`.lp-image-align-btn[data-align="${align}"]`)?.classList.add('active');
  }

  private saveEdit(): void {
    if (!this.editingImage) return;
    const activeButton = this.editModal?.querySelector('.lp-image-align-btn.active') as HTMLElement | null;
    const align = activeButton?.dataset.align || 'left';
    const wrap = this.elements.editTextWrap?.checked ?? true;
    this.applyStylesToImage(this.editingImage, this.elements.editWidth?.value, this.elements.editHeight?.value, align, wrap);
    this.editingImage.alt = this.elements.editAlt?.value || '';
    this.closeEditModal();
    this.editingImage = null;
    this.editor.emitEditorInput({ reason: 'image-edited' });
  }

  private applyStylesToImage(img: HTMLImageElement, width?: string, height?: string, align = 'left', wrap = true): void {
    const styles: string[] = [];
    if (width) styles.push(`width: ${Number(width)}px`);
    if (height) styles.push(`height: ${Number(height)}px`);

    img.setAttribute('data-align', align);
    img.setAttribute('data-text-wrap', String(wrap));

    if (wrap) {
      if (align === 'left') styles.push('float: left', 'margin: 0 16px 16px 0', 'display: inline');
      if (align === 'right') styles.push('float: right', 'margin: 0 0 16px 16px', 'display: inline');
      if (align === 'center') styles.push('display: block', 'margin: 0 auto 16px auto', 'float: none', 'clear: both');
    } else {
      styles.push('float: none', 'clear: both');
      if (align === 'left') styles.push('display: block', 'margin: 16px auto 16px 0');
      if (align === 'right') styles.push('display: block', 'margin: 16px 0 16px auto');
      if (align === 'center') styles.push('display: block', 'margin: 16px auto');
    }

    img.style.cssText = styles.join('; ');
  }

  destroy(): void {
    this.contextMenu?.remove();
    this.uploadModal?.remove();
    this.editModal?.remove();
  }
}
