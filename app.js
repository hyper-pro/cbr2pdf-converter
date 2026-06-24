/* ============================================
   CBR2PDF — App Logic (Batch Mode)
   Supports: CBZ (ZIP), CBR (RAR), CB7 (7Z), ZIP
   Powered by Unarchiver.js client-side parser
   ============================================ */

// ---- Background Particles ----
(function createParticles() {
  const container = document.getElementById('bgParticles');
  const colors = ['#8B5CF6', '#EC4899', '#34D399', '#60A5FA', '#FFD93D'];
  for (let i = 0; i < 30; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 5 + 2;
    const color = colors[Math.floor(Math.random() * colors.length)];
    p.style.cssText = `
      left: ${Math.random() * 100}%;
      width: ${size}px;
      height: ${size}px;
      background: ${color};
      animation-duration: ${Math.random() * 20 + 15}s;
      animation-delay: ${Math.random() * 20}s;
      opacity: 0.3;
    `;
    container.appendChild(p);
  }
})();

// ---- State ----
let fileQueue = []; // Array of objects: { id, file, name, size, status }
let isConverting = false;

// ---- DOM Refs ----
const dropZone        = document.getElementById('dropZone');
const fileInput       = document.getElementById('fileInput');
const btnSelect       = document.getElementById('btnSelect');
const btnConvert      = document.getElementById('btnConvert');
const btnAgain        = document.getElementById('btnAgain');
const fileSection     = document.getElementById('fileSection');
const settingsPanel   = document.getElementById('settingsPanel');
const progressSection  = document.getElementById('progressSection');
const successSection  = document.getElementById('successSection');
const filesListEl     = document.getElementById('filesList');
const fileCountText   = document.getElementById('fileCountText');
const progressFill    = document.getElementById('progressFill');
const progressPct     = document.getElementById('progressPct');
const progressLabel   = document.getElementById('progressLabel');
const progressSub     = document.getElementById('progressSub');
const successSub      = document.getElementById('successSub');
const qualityInput    = document.getElementById('pdfQuality');
const qualityVal      = document.getElementById('qualityVal');
const errorToast      = document.getElementById('errorToast');
const toastMsg        = document.getElementById('toastMsg');

// ---- Quality slider live update ----
qualityInput.addEventListener('input', () => {
  qualityVal.textContent = Math.round(qualityInput.value * 100) + '%';
});

// ---- Drag & Drop ----
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragging');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('dragging');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragging');
  if (isConverting) return;
  const files = e.dataTransfer.files;
  if (files.length > 0) handleFiles(files);
});

dropZone.addEventListener('click', (e) => {
  if (isConverting) return;
  if (e.target === dropZone || e.target.closest('.drop-inner')) {
    if (!e.target.closest('.btn-select')) fileInput.click();
  }
});

btnSelect.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isConverting) return;
  fileInput.click();
});

fileInput.addEventListener('change', () => {
  if (isConverting) return;
  if (fileInput.files.length > 0) handleFiles(fileInput.files);
});

// ---- Convert & Download All ----
btnConvert.addEventListener('click', () => {
  if (fileQueue.length === 0) return showError('Please select files first.');
  if (isConverting) return;
  processBatchQueue();
});

// ---- Convert Again / Reset ----
btnAgain.addEventListener('click', () => {
  resetState();
});

// ---- Handle Selected Files ----
function handleFiles(files) {
  const validExts = ['.cbr', '.cbz', '.cb7', '.zip'];
  let addedCount = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const name = file.name.toLowerCase();

    if (!validExts.some(ext => name.endsWith(ext))) {
      showError(`Skipped "${file.name}": Unsupported format.`);
      continue;
    }

    // Check if file is already in queue
    if (fileQueue.some(item => item.name === file.name && item.file.size === file.size)) {
      continue;
    }

    const fileId = 'file_' + Math.random().toString(36).substr(2, 9);
    fileQueue.push({
      id: fileId,
      file: file,
      name: file.name,
      size: (file.size / 1048576).toFixed(2) + ' MB',
      status: 'queued'
    });
    addedCount++;
  }

  if (addedCount > 0) {
    renderFileList();
    showSections();
  }
}

// ---- Render Files List ----
function renderFileList() {
  filesListEl.innerHTML = '';
  fileCountText.textContent = fileQueue.length;

  fileQueue.forEach(item => {
    const itemEl = document.createElement('div');
    itemEl.className = 'file-item';
    itemEl.innerHTML = `
      <div class="file-item-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
      </div>
      <div class="file-item-meta">
        <span class="file-item-name" title="${item.name}">${item.name}</span>
        <span class="file-item-size">${item.size}</span>
      </div>
      <span class="file-item-status ${item.status}">${item.status}</span>
      <button class="btn-file-remove" onclick="removeQueueItem('${item.id}')" title="Remove file" ${isConverting ? 'disabled' : ''}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    `;
    filesListEl.appendChild(itemEl);
  });
}

// ---- Remove Queue Item ----
window.removeQueueItem = function(id) {
  if (isConverting) return;
  fileQueue = fileQueue.filter(item => item.id !== id);
  renderFileList();
  if (fileQueue.length === 0) {
    resetState();
  }
};

// ---- Process Batch Queue Sequentially ----
async function processBatchQueue() {
  isConverting = true;
  hideFileAndSettings();
  
  const totalFiles = fileQueue.length;
  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < totalFiles; i++) {
    const fileItem = fileQueue[i];
    fileItem.status = 'processing';
    renderFileList();

    showProgress(`[${i + 1}/${totalFiles}] Processing "${fileItem.name}"...`, 5);
    updateProgressSub('Extracting archive entries...');

    try {
      const pdfBlob = await extractAndConvertFile(fileItem.file, (stepLabel, pct) => {
        updateProgress(`[${i + 1}/${totalFiles}] "${fileItem.name}": ${stepLabel}`, pct);
      });

      // Trigger instant download for this file
      const pdfFilename = fileItem.name.replace(/\.[^.]+$/, '') + '.pdf';
      triggerDownload(pdfBlob, pdfFilename);

      fileItem.status = 'done';
      successCount++;
    } catch (err) {
      console.error(`Error processing file "${fileItem.name}":`, err);
      fileItem.status = 'error';
      failCount++;
      showError(`Failed: "${fileItem.name}" - ${err.message}`);
    }

    renderFileList();
    await sleep(200);
  }

  // Finished all files
  isConverting = false;
  hideProgress();
  
  successSub.innerHTML = `Successfully converted <strong>${successCount}</strong> of ${totalFiles} file(s).<br/>Downloaded directly to your default download folder.`;
  successSection.style.display = 'flex';
}

// ---- Extract & Convert a Single File ----
async function extractAndConvertFile(file, progressCallback) {
  progressCallback('Opening archive...', 10);
  
  const archive = await Unarchiver.open(file);
  const imageEntries = archive.entries.filter(entry => entry.is_file && isImageFile(entry.name));

  if (imageEntries.length === 0) {
    throw new Error('No images found in the archive.');
  }

  // Extract all images sequentially
  const images = [];
  for (let i = 0; i < imageEntries.length; i++) {
    const entry = imageEntries[i];
    try {
      const entryFile = await entry.read();
      const dataUrl = await blobToDataUrl(entryFile);
      images.push({ name: entry.name, dataUrl });
    } catch (err) {
      console.warn(`Skipped image "${entry.name}":`, err);
    }
    const percent = Math.round(10 + ((i + 1) / imageEntries.length) * 40); // 10% to 50%
    progressCallback(`Extracted ${i + 1}/${imageEntries.length} pages...`, percent);
  }

  if (images.length === 0) {
    throw new Error('Could not extract any valid images.');
  }

  // Sort images naturally by filename
  images.sort((a, b) => naturalSort(a.name, b.name));

  // Build PDF
  progressCallback('Creating PDF pages...', 55);
  const quality = parseFloat(qualityInput.value);
  const pageSizeSetting = document.getElementById('pageSize').value;
  const marginMm = parseInt(document.getElementById('pdfMargin').value);
  const order = document.getElementById('pageOrder').value;

  if (order === 'desc') images.reverse();

  const { jsPDF } = window.jspdf;
  let pdf = null;

  for (let i = 0; i < images.length; i++) {
    const { dataUrl } = images[i];
    const [imgW, imgH] = await getImageDimensions(dataUrl);

    let pageW, pageH;
    if (pageSizeSetting === 'a4') {
      pageW = 210; pageH = 297;
    } else if (pageSizeSetting === 'letter') {
      pageW = 215.9; pageH = 279.4;
    } else if (pageSizeSetting === 'a5') {
      pageW = 148; pageH = 210;
    } else {
      // Auto: scale to fit keeping aspect ratio
      pageW = imgW * 0.264583; // px to mm at 96 DPI
      pageH = imgH * 0.264583;

      if (pageW > 300) {
        const ratio = 300 / pageW;
        pageW *= ratio;
        pageH *= ratio;
      }
    }

    const orientation = pageW > pageH ? 'l' : 'p';

    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: 'mm', format: [pageW, pageH] });
    } else {
      pdf.addPage([pageW, pageH], orientation);
    }

    const availW = pageW - marginMm * 2;
    const availH = pageH - marginMm * 2;
    const imgAspect = imgW / imgH;
    const pageAspect = availW / availH;

    let drawW, drawH;
    if (imgAspect > pageAspect) {
      drawW = availW;
      drawH = availW / imgAspect;
    } else {
      drawH = availH;
      drawW = availH * imgAspect;
    }

    const offsetX = marginMm + (availW - drawW) / 2;
    const offsetY = marginMm + (availH - drawH) / 2;

    const imgType = detectImageType(dataUrl);

    // Apply quality compression if specified (< 1.0)
    let finalDataUrl = dataUrl;
    if (quality < 1 && (imgType === 'JPEG' || imgType === 'PNG')) {
      finalDataUrl = await compressImage(dataUrl, imgType, quality);
    }

    pdf.addImage(finalDataUrl, imgType, offsetX, offsetY, drawW, drawH, undefined, 'FAST');

    const percent = Math.round(55 + ((i + 1) / images.length) * 40); // 55% to 95%
    progressCallback(`Rendering page ${i + 1}/${images.length}...`, percent);
  }

  progressCallback('Finalizing PDF...', 97);
  await sleep(100);
  return pdf.output('blob');
}

// ---- Image Helpers ----
function isImageFile(path) {
  const lower = path.toLowerCase();
  return /\.(jpg|jpeg|png|gif|webp|bmp|tiff?)$/.test(lower) && !lower.includes('__macosx') && !lower.startsWith('.');
}

function detectImageType(dataUrl) {
  if (dataUrl.includes('data:image/png')) return 'PNG';
  if (dataUrl.includes('data:image/gif')) return 'GIF';
  if (dataUrl.includes('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => resolve([800, 1200]);
    img.src = dataUrl;
  });
}

function compressImage(dataUrl, type, quality) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function naturalSort(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---- UI Helpers ----
function showProgress(label, pct) {
  progressSection.style.display = 'flex';
  progressLabel.textContent = label;
  progressFill.style.width = pct + '%';
  progressPct.textContent = pct + '%';
}

function updateProgress(label, pct) {
  progressLabel.textContent = label;
  progressFill.style.width = pct + '%';
  progressPct.textContent = pct + '%';
}

function updateProgressSub(subText) {
  progressSub.textContent = subText;
}

function hideProgress() {
  progressSection.style.display = 'none';
}

function hideFileAndSettings() {
  fileSection.style.display = 'none';
  settingsPanel.style.display = 'none';
}

function showSections() {
  settingsPanel.style.display = 'block';
  fileSection.style.display = 'block';
  successSection.style.display = 'none';
  progressSection.style.display = 'none';
}

function showError(msg) {
  toastMsg.textContent = msg;
  errorToast.classList.add('visible');
  setTimeout(() => errorToast.classList.remove('visible'), 4000);
}

function resetState() {
  fileQueue = [];
  isConverting = false;
  fileInput.value = '';
  fileSection.style.display = 'none';
  settingsPanel.style.display = 'none';
  progressSection.style.display = 'none';
  successSection.style.display = 'none';
}
