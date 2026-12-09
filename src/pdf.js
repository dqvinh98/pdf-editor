import { PDFDocument, PDFName, PDFNumber, PDFHexString, StandardFonts, degrees, rgb, rectangle, setLineWidth, setStrokingColor, stroke } from 'pdf-lib';

const ink = rgb(.11, .20, .17);
const green = rgb(.04, .38, .29);
const muted = rgb(.32, .39, .37);
const line = rgb(.81, .86, .83);

export async function makeSample() {
  const pdf = await PDFDocument.create();
  const roman = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595, 780]);
  const text = (text, x, y, size, color = ink, font = roman) =>
    page.drawText(text, { x, y, size, font, color });
  const rule = (y, x = 44, end = 551) =>
    page.drawLine({ start: { x, y }, end: { x: end, y }, color: line, thickness: 1 });
  const square = (x, y) =>
    page.drawRectangle({ x, y, width: 15, height: 15, borderWidth: 1, borderColor: line });
  page.drawRectangle({ x: 44, y: 715, width: 33, height: 33, color: green });
  text('F', 55, 724, 17, rgb(1, 1, 1), bold);
  text('FORM STUDIO', 87, 727, 13, green, bold);
  text('SAMPLE DOCUMENT', 431, 727, 10, muted, bold);
  rule(693);
  text('Event Registration', 44, 639, 33, ink, bold);
  text('Complete the information below to register for the event.', 45, 612, 13, muted);
  text('01  Personal information', 44, 553, 17, green, bold);
  text('Full name', 44, 522, 12, ink, bold);
  text('Email address', 313, 522, 12, ink, bold);
  rule(478, 44, 280);
  rule(478, 313, 551);
  text('02  Attendance', 44, 422, 17, green, bold);
  text('How will you attend?', 44, 393, 12, ink, bold);
  for (const [x, label] of [[52, 'In person'], [234, 'Online']]) {
    page.drawCircle({ x, y: 358, size: 7.5, borderWidth: 1, borderColor: line });
    text(label, x + 17, 354, 12);
  }
  square(44, 313);
  text('Send me updates about this event.', 68, 316, 12);
  rule(278);
  text('03  Confirmation', 44, 235, 17, green, bold);
  text('Signature', 44, 202, 12, ink, bold);
  text('Date', 390, 202, 12, ink, bold);
  rule(145, 44, 340);
  rule(145, 390, 551);
  rule(82);
  text('Event Registration', 44, 57, 10, muted);
  text('1 / 1', 529, 57, 10, muted);
  return pdf.save();
}

function addSignature(pdf, form, page, name, { x, y, width, height, rotate }) {
  const context = pdf.context;
  const angle = rotate.angle * Math.PI / 180;
  const right = [Math.cos(angle), Math.sin(angle)];
  const up = [-right[1], right[0]];
  const x2 = x + width * right[0] + height * up[0];
  const y2 = y + width * right[1] + height * up[1];
  const field = context.obj({ FT: 'Sig', T: PDFHexString.fromText(name), Kids: [] });
  const ref = context.register(field);
  const left = Math.min(x, x2);
  const bottom = Math.min(y, y2);
  const boxWidth = Math.abs(x2 - x);
  const boxHeight = Math.abs(y2 - y);
  const border = Math.min(1, boxWidth / 2, boxHeight / 2);
  const appearance = context.register(context.formXObject([
    setStrokingColor(green),
    setLineWidth(border),
    rectangle(border / 2, border / 2, boxWidth - border, boxHeight - border),
    stroke(),
  ], { BBox: [0, 0, boxWidth, boxHeight] }));
  const widget = context.obj({
    Type: 'Annot', Subtype: 'Widget', Parent: ref, P: page.ref, F: 4,
    Rect: [left, bottom, left + boxWidth, bottom + boxHeight],
    AP: { N: appearance },
    MK: { R: rotate.angle, BC: [.04, .38, .29] },
    BS: { W: 1, S: 'S' },
  });
  const widgetRef = context.register(widget);
  field.get(PDFName.of('Kids')).push(widgetRef);
  form.acroForm.addField(ref);
  page.node.addAnnot(widgetRef);
  return field;
}

function setFieldProperties(dict, { required, tooltip }) {
  if (required) dict.set(PDFName.of('Ff'), PDFNumber.of(
    (dict.lookupMaybe(PDFName.of('Ff'), PDFNumber)?.asNumber() ?? 0) | 2,
  ));
  if (tooltip?.trim()) dict.set(PDFName.of('TU'), PDFHexString.fromText(tooltip.trim()));
}

function getExportName(name, field, adobeSign) {
  if (!adobeSign) return name;
  const required = field.required ? '*' : '';
  if (field.kind !== 'signature') return required + name + '_es_:signer1';
  const signer = (field.signer ?? 'signer1').trim();
  if (!/^signer[1-9][0-9]*$/.test(signer)) {
    throw new Error('Signer của trường "' + name + '" phải có dạng signer1, signer2, …');
  }
  return required + name + '_es_:' + signer + ':signature';
}

export async function exportPdf(bytes, fields, document, { adobeSign = false } = {}) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const acroForm = pdf.catalog.getAcroForm();
  if (acroForm?.dict.has(PDFName.of('XFA'))) {
    throw new Error('Định dạng biểu mẫu XFA chưa được hỗ trợ.');
  }
  const form = pdf.getForm();
  if (form.getFields().some(field =>
    field.acroField.getInheritableAttribute(PDFName.of('FT')) === PDFName.of('Sig') &&
    field.acroField.dict.has(PDFName.of('V')))) {
    throw new Error('PDF đã có chữ ký số. Hãy mở bản PDF chưa ký để giữ nguyên chữ ký hiện có.');
  }
  const existing = new Set(form.getFields().map(field => field.getName()));
  const radioGroups = new Map();
  const optionsByGroup = new Map();
  const viewports = new Map();
  const kindsByName = new Map();

  for (const field of fields) {
    const label = field.name.trim();
    if (!/^[A-Za-z][A-Za-z0-9 _-]*$/.test(label) || /_es_/i.test(label)) {
      throw new Error('Tên trường phải bắt đầu bằng chữ cái tiếng Anh và chỉ chứa chữ cái, số, dấu cách, gạch ngang hoặc gạch dưới. Không dùng _es_.');
    }
    const kind = kindsByName.get(label);
    if (kind && !(kind === 'radio' && field.kind === 'radio')) {
      throw new Error('Tên trường đã được sử dụng: ' + label);
    }
    kindsByName.set(label, field.kind);
    const name = getExportName(label, field, adobeSign);
    const conflicts = [...existing].some(taken =>
      taken === name || taken.startsWith(name + '.') || name.startsWith(taken + '.'));
    if (conflicts && !(field.kind === 'radio' && radioGroups.has(name))) {
      throw new Error('Tên trường đã được sử dụng: ' + label);
    }

    if (!viewports.has(field.page)) {
      const sourcePage = await document.getPage(field.page);
      viewports.set(field.page, sourcePage.getViewport({ scale: 1 }));
    }
    const viewport = viewports.get(field.page);
    const page = pdf.getPage(field.page - 1);
    const [x, y] = viewport.convertToPdfPoint(field.x, field.y + field.height);
    const [endX, endY] = viewport.convertToPdfPoint(field.x + field.width, field.y);
    const rotated = viewport.rotation % 180 !== 0;
    const position = {
      x, y, width: Math.abs(rotated ? endY - y : endX - x),
      height: Math.abs(rotated ? endX - x : endY - y),
      rotate: degrees(viewport.rotation), borderWidth: 1, borderColor: green,
    };

    if (field.kind === 'signature' && !adobeSign) {
      setFieldProperties(addSignature(pdf, form, page, name, position), field);
    } else if (field.kind === 'text' || field.kind === 'signature') {
      const input = form.createTextField(name);
      input.addToPage(page, position);
      setFieldProperties(input.acroField.dict, field);
    } else if (field.kind === 'checkbox') {
      const checkbox = form.createCheckBox(name);
      checkbox.addToPage(page, position);
      setFieldProperties(checkbox.acroField.dict, field);
    } else if (field.kind === 'radio') {
      if (!radioGroups.has(name)) {
        const group = form.createRadioGroup(name);
        setFieldProperties(group.acroField.dict, field);
        radioGroups.set(name, group);
        optionsByGroup.set(name, new Set());
      }
      const option = field.option.trim();
      const options = optionsByGroup.get(name);
      if (!option || options.has(option)) throw new Error('Các lựa chọn trong nhóm radio phải có giá trị riêng.');
      options.add(option);
      radioGroups.get(name).addOptionToPage(option, page, position);
    }
    existing.add(name);
  }
  return pdf.save({ updateFieldAppearances: false });
}
