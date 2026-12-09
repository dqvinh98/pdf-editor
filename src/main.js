import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import icons from './icons.js';
import { exportPdf, makeSample } from './pdf.js';
import './style.css';

GlobalWorkerOptions.workerSrc = workerUrl;
const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const overlay = byId('fields');
const canvas = byId('canvas');
const tools = [...document.querySelectorAll('[data-tool]')];
const signatureSizes = [
  ['signature-width', 'width', 'pageWidth'],
  ['signature-height', 'height', 'pageHeight'],
  ['signature-font-size', 'fontSize', 'height'],
];
const definitions = {
  text: { label: 'Văn bản', prefix: 'Text', icon: 'type', width: 160, height: 25 },
  checkbox: { label: 'Hộp kiểm', prefix: 'Checkbox', icon: 'square-check', width: 18, height: 18 },
  radio: { label: 'Nút radio', prefix: 'Radio', icon: 'circle-dot', width: 18, height: 18 },
  signature: { label: 'Chữ ký', prefix: 'Signature', icon: 'signature', width: 170, height: 35 },
};

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icons[node.dataset.icon];

let source;
let bytes;
let filename;
let pageNumber = 1;
let zoom = 1;
let scale = 1;
let pageSize;
let fields = [];
let selected;
let activeTool = 'select';
let sequence = 0;
let renderVersion = 0;
let loadVersion = 0;
let renderTask;
let exporting = false;
let loading = false;

function notify(message = '', error = false) {
  const notice = byId('notice');
  notice.hidden = !message;
  notice.classList.toggle('error', error);
  notice.textContent = message;
}

function setTool(tool) {
  activeTool = tool;
  overlay.classList.toggle('placing', tool !== 'select');
  for (const button of tools) button.setAttribute('aria-pressed', button.dataset.tool === tool);
}

function updateControls() {
  byId('open').disabled = exporting;
  byId('download').disabled = !source || loading || exporting || !fields.length;
  byId('prev').disabled = !source || loading || pageNumber === 1;
  byId('next').disabled = !source || loading || pageNumber === source.numPages;
  byId('page-label').textContent = source ? `Trang ${pageNumber} / ${source.numPages}` : '';
  byId('zoom-reset').textContent = Math.round(zoom * 100) + '%';
  byId('zoom-in').disabled = !source || zoom >= 2.5;
  byId('zoom-out').disabled = !source || zoom <= .5;
}

async function drawPage() {
  if (!source) return;
  const version = ++renderVersion;
  renderTask?.cancel();
  overlay.style.pointerEvents = 'none';
  updateControls();
  try {
    const page = await source.getPage(pageNumber);
    if (version !== renderVersion) return;
    const base = page.getViewport({ scale: 1 });
    const padding = parseFloat(getComputedStyle(viewport).paddingLeft) * 2;
    const availableWidth = Math.max(1, viewport.clientWidth - padding);
    const newScale = Math.min(1, availableWidth / base.width) * zoom;
    const view = page.getViewport({ scale: newScale });
    const pixelRatio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(16000000 / (view.width * view.height)),
      8192 / Math.max(view.width, view.height));
    const buffer = document.createElement('canvas');
    buffer.width = Math.max(1, Math.ceil(view.width * pixelRatio));
    buffer.height = Math.max(1, Math.ceil(view.height * pixelRatio));
    renderTask = page.render({
      canvasContext: buffer.getContext('2d'), viewport: view,
      transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
    });
    await renderTask.promise;
    if (version !== renderVersion) return;
    scale = newScale;
    pageSize = base;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.style.width = view.width + 'px';
    canvas.style.height = view.height + 'px';
    canvas.getContext('2d').drawImage(buffer, 0, 0);
    byId('paper').hidden = false;
    byId('viewer-message').hidden = true;
    drawFields();
  } catch (error) {
    if (version === renderVersion && error.name !== 'RenderingCancelledException') {
      byId('paper').hidden = true;
      byId('viewer-message').textContent = 'Không thể hiển thị trang PDF này.';
      byId('viewer-message').hidden = false;
    }
  } finally {
    if (version === renderVersion) overlay.style.pointerEvents = '';
  }
}

async function loadPdf(data, name) {
  const version = ++loadVersion;
  loading = true;
  updateControls();
  notify();
  let task;
  try {
    const input = await data;
    if (version !== loadVersion) return;
    const assets = import.meta.env.BASE_URL + 'pdfjs/';
    task = getDocument({
      data: input.slice(), isEvalSupported: false,
      cMapUrl: assets + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: assets + 'standard_fonts/', wasmUrl: assets + 'wasm/',
    });
    const doc = await task.promise;
    if (version !== loadVersion) {
      await task.destroy();
      return;
    }
    renderTask?.cancel();
    if (source) void source.destroy().catch(() => {});
    source = doc;
    bytes = input;
    filename = name;
    pageNumber = 1;
    zoom = 1;
    fields = [];
    selected = undefined;
    sequence = 0;
    viewport.scrollTo(0, 0);
    byId('filename').textContent = name;
    byId('doc-meta').textContent = `${doc.numPages} trang · ${Math.max(1, Math.round(input.byteLength / 1024))} KB`;
    setTool('select');
    drawSidebar();
    await drawPage();
  } catch (error) {
    if (task) void task.destroy().catch(() => {});
    if (version === loadVersion) {
      const message = error.name === 'PasswordException'
        ? 'PDF được bảo vệ bằng mật khẩu. Hãy mở một bản PDF đã bỏ mật khẩu.'
        : 'Không thể mở tệp này. Hãy chọn một tệp PDF hợp lệ.';
      notify(message, true);
      if (!source) {
        byId('filename').textContent = 'Chưa mở PDF';
        byId('viewer-message').textContent = 'Chọn “Mở PDF” hoặc kéo tệp vào đây.';
      }
    }
  } finally {
    if (version === loadVersion) {
      loading = false;
      updateControls();
    }
  }
}

function positionWidget(widget, field) {
  widget.style.left = field.x * scale + 'px';
  widget.style.top = field.y * scale + 'px';
  widget.style.width = field.width * scale + 'px';
  widget.style.height = field.height * scale + 'px';
  if (field.kind === 'signature') widget.style.fontSize = field.fontSize * scale + 'px';
}

function drawFields() {
  overlay.replaceChildren();
  for (const field of fields.filter(field => field.page === pageNumber)) {
    const widget = document.createElement('button');
    widget.className = 'widget';
    widget.dataset.kind = field.kind;
    widget.dataset.id = field.id;
    widget.innerHTML = icons[definitions[field.kind].icon];
    if (field.kind === 'text') widget.append(document.createTextNode(field.name));
    if (field.kind === 'signature') {
      const caption = document.createElement('span');
      caption.className = 'signature-label';
      caption.textContent = field.name;
      widget.append(caption);
    }
    const label = field.kind === 'radio' ? field.name + ' · ' + field.option : field.name;
    widget.title = field.tooltip.trim() || label;
    widget.setAttribute('aria-label', field.required ? label + ' (bắt buộc)' : label);
    widget.setAttribute('aria-pressed', field === selected);
    positionWidget(widget, field);
    widget.addEventListener('click', event => {
      event.stopPropagation();
      selectField(field);
    });
    widget.addEventListener('pointerdown', event => {
      if (event.button !== 0 || activeTool !== 'select') return;
      const startX = event.clientX;
      const startY = event.clientY;
      const originX = field.x;
      const originY = field.y;
      widget.setPointerCapture(event.pointerId);
      const move = pointer => {
        moveField(field, originX + (pointer.clientX - startX) / scale, originY + (pointer.clientY - startY) / scale);
        positionWidget(widget, field);
      };
      widget.addEventListener('pointermove', move);
      widget.addEventListener('lostpointercapture', () => widget.removeEventListener('pointermove', move), { once: true });
    });
    widget.addEventListener('keydown', event => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!delta) return;
      event.preventDefault();
      moveField(field, field.x + delta[0], field.y + delta[1]);
      positionWidget(widget, field);
    });
    overlay.append(widget);
  }
}

function moveField(field, x, y) {
  field.x = Math.max(0, Math.min(field.pageWidth - field.width, x));
  field.y = Math.max(0, Math.min(field.pageHeight - field.height, y));
}

function drawSidebar() {
  const list = byId('field-list');
  list.replaceChildren();
  byId('count').textContent = fields.length;
  if (!fields.length) {
    const message = document.createElement('p');
    message.textContent = 'Chưa có trường nào.';
    list.append(message);
  }
  for (const field of fields) {
    const button = document.createElement('button');
    button.className = 'field-row';
    button.setAttribute('aria-current', field === selected);
    const text = document.createElement('strong');
    text.textContent = field.kind === 'radio' ? field.name + ' · ' + field.option : field.name;
    if (field.kind === 'signature' && byId('export-format').value === 'adobe' && field.signer.trim()) {
      text.append(' · ' + field.signer.trim());
    }
    const page = document.createElement('span');
    page.textContent = 'Trang ' + field.page;
    button.append(text, page);
    button.addEventListener('click', () => {
      selectField(field);
      if (pageNumber !== field.page) changePage(field.page, true);
      else overlay.querySelector(`[data-id="${field.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    list.append(button);
  }
}

function showSignatureSizes(field) {
  for (const [id, key, maxKey] of signatureSizes) {
    byId(id).max = field[maxKey];
    byId(id).value = Number(field[key].toFixed(2));
  }
}

function selectField(field) {
  selected = field;
  if (field) setTool('select');
  byId('properties').hidden = !field;
  if (field) {
    byId('name').value = field.name;
    byId('field-label').textContent = field.kind === 'radio' ? 'Tên nhóm radio' : 'Tên trường';
    byId('option-properties').hidden = field.kind !== 'radio' && field.kind !== 'checkbox';
    byId('option-label').textContent = field.kind === 'checkbox' ? 'Export value' : 'Giá trị lựa chọn';
    byId('option').value = field.option ?? '';
    byId('tooltip').value = field.tooltip;
    byId('required').checked = field.required;
    byId('signer').value = field.signer ?? '';
  }
  byId('signature-size').hidden = field?.kind !== 'signature';
  if (field?.kind === 'signature') showSignatureSizes(field);
  byId('signature-properties').hidden = field?.kind !== 'signature' || byId('export-format').value !== 'adobe';
  drawSidebar();
  for (const widget of overlay.children) widget.setAttribute('aria-pressed', Number(widget.dataset.id) === field?.id);
}

function addField(x, y) {
  if (!pageSize || activeTool === 'select' || loading) return;
  const kind = activeTool;
  const definition = definitions[kind];
  const id = ++sequence;
  const group = kind === 'radio' ? findRadioGroup('Radio') : undefined;
  const field = {
    id, kind, name: kind === 'radio' ? 'Radio' : definition.prefix + '_' + id,
    option: kind === 'radio' ? 'Option_' + id : kind === 'checkbox' ? 'Yes' : undefined,
    signer: kind === 'signature' ? 'signer1' : undefined,
    tooltip: group?.tooltip ?? '',
    required: group?.required ?? false,
    page: pageNumber,
    pageWidth: pageSize.width,
    pageHeight: pageSize.height,
    fontSize: Math.min(11, pageSize.height),
    width: Math.min(definition.width, pageSize.width),
    height: Math.min(definition.height, pageSize.height),
  };
  moveField(field, x, y);
  fields.push(field);
  selectField(field);
  drawFields();
  updateControls();
}

async function changePage(number, focusField = false) {
  if (!source || number < 1 || number > source.numPages) return;
  pageNumber = number;
  if (selected?.page !== number) selectField(undefined);
  viewport.scrollTo(0, 0);
  await drawPage();
  if (focusField && selected?.page === number) {
    overlay.querySelector(`[data-id="${selected.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

for (const tool of tools) tool.addEventListener('click', () => {
  selectField(undefined);
  setTool(tool.dataset.tool);
});
overlay.tabIndex = 0;
overlay.addEventListener('click', event => {
  if (activeTool === 'select') selectField(undefined);
  else {
    const bounds = overlay.getBoundingClientRect();
    addField((event.clientX - bounds.left) / scale, (event.clientY - bounds.top) / scale);
  }
});
overlay.addEventListener('keydown', event => {
  if (event.target === overlay && event.key === 'Enter' && pageSize && activeTool !== 'select') {
    addField(pageSize.width / 2, pageSize.height / 2);
  }
});

function findRadioGroup(name) {
  return fields.find(field => field !== selected && field.kind === 'radio' && field.name.trim() === name.trim());
}

function updateFieldProperty(property, value) {
  if (!selected) return;
  const group = selected.kind === 'radio'
    ? fields.filter(field => field.kind === 'radio' && field.name.trim() === selected.name.trim())
    : [selected];
  for (const field of group) field[property] = value;
  drawSidebar();
  drawFields();
}

byId('name').addEventListener('input', event => {
  if (!selected) return;
  selected.name = event.target.value;
  drawSidebar();
  drawFields();
});
byId('name').addEventListener('change', () => {
  if (selected?.kind !== 'radio') return;
  const group = findRadioGroup(selected.name);
  if (!group) return;
  selected.tooltip = group.tooltip;
  selected.required = group.required;
  byId('tooltip').value = group.tooltip;
  byId('required').checked = group.required;
  drawFields();
});
byId('tooltip').addEventListener('input', event => updateFieldProperty('tooltip', event.target.value));
byId('required').addEventListener('change', event => updateFieldProperty('required', event.target.checked));
for (const [id, key, maxKey] of signatureSizes) {
  byId(id).addEventListener('change', event => {
    const field = selected;
    if (field?.kind !== 'signature') return;
    const value = event.target.valueAsNumber;
    if (Number.isFinite(value)) {
      field[key] = Math.min(field[maxKey], Math.max(1, value));
      field.fontSize = Math.min(field.fontSize, field.height);
      moveField(field, field.x, field.y);
    }
    showSignatureSizes(field);
    const widget = overlay.querySelector(`[data-id="${field.id}"]`);
    if (widget && field.page === pageNumber) positionWidget(widget, field);
  });
}

byId('signer').addEventListener('input', event => {
  if (selected?.kind !== 'signature') return;
  selected.signer = event.target.value;
  drawSidebar();
});
byId('export-format').addEventListener('change', event => {
  const adobeSign = event.target.value === 'adobe';
  byId('export-note').hidden = !adobeSign;
  byId('signature-properties').hidden = !adobeSign || selected?.kind !== 'signature';
  drawSidebar();
});
byId('option').addEventListener('input', event => {
  if (!selected) return;
  selected.option = event.target.value;
  drawSidebar();
  drawFields();
});
byId('remove').addEventListener('click', () => {
  fields = fields.filter(field => field !== selected);
  selectField(undefined);
  drawFields();
  updateControls();
});
byId('prev').addEventListener('click', () => changePage(pageNumber - 1));
byId('next').addEventListener('click', () => changePage(pageNumber + 1));
byId('zoom-out').addEventListener('click', () => { zoom = Math.max(.5, zoom - .25); void drawPage(); });
byId('zoom-in').addEventListener('click', () => { zoom = Math.min(2.5, zoom + .25); void drawPage(); });
byId('zoom-reset').addEventListener('click', () => { zoom = 1; void drawPage(); });

byId('open').addEventListener('click', () => byId('file').click());
function openFile(file) {
  if (file && !exporting) void loadPdf(file.arrayBuffer().then(buffer => new Uint8Array(buffer)), file.name);
}
byId('file').addEventListener('change', event => {
  openFile(event.target.files[0]);
  event.target.value = '';
});
for (const name of ['dragover', 'drop']) {
  document.addEventListener(name, event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    const overViewer = viewport.contains(event.target);
    viewport.classList.toggle('dragover', name === 'dragover' && overViewer);
    if (name === 'drop' && overViewer) openFile(event.dataTransfer.files[0]);
  });
}
viewport.addEventListener('dragleave', event => {
  if (!viewport.contains(event.relatedTarget)) viewport.classList.remove('dragover');
});
byId('download').addEventListener('click', async () => {
  exporting = true;
  updateControls();
  notify();
  const name = filename;
  try {
    const adobeSign = byId('export-format').value === 'adobe';
    const result = await exportPdf(bytes, fields.map(field => ({ ...field })), source, { adobeSign });
    const url = URL.createObjectURL(new Blob([result], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name.replace(/\.pdf$/i, '') + (adobeSign ? '-acrobat-sign.pdf' : '-edited.pdf');
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    notify(error.message || 'Không thể tạo tệp PDF.', true);
  } finally {
    exporting = false;
    updateControls();
  }
});

let viewportWidth = viewport.clientWidth;
new ResizeObserver(() => {
  if (viewport.clientWidth === viewportWidth) return;
  viewportWidth = viewport.clientWidth;
  void drawPage();
}).observe(viewport);
drawSidebar();
void loadPdf(makeSample(), 'event-registration-demo.pdf');
