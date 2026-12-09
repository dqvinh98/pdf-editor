import { PDFDocument, PDFDict, PDFName, PDFNumber, PDFHexString, StandardFonts, degrees, rgb, rectangle, setLineWidth, setStrokingColor, stroke, concatTransformationMatrix, drawText, radians } from 'pdf-lib';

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

function signatureAppearance(pdf, font, label, width, height, rotate, fontSize) {
  const angle = rotate.angle * Math.PI / 180;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  const endX = width * cos - height * sin;
  const endY = width * sin + height * cos;
  const boxWidth = Math.abs(endX);
  const boxHeight = Math.abs(endY);
  const border = Math.min(1, width / 2, height / 2);
  const fontName = PDFName.of('SignatureLabel');
  const appearance = pdf.context.register(pdf.context.formXObject([
    concatTransformationMatrix(cos, sin, -sin, cos, -Math.min(0, endX), -Math.min(0, endY)),
    setStrokingColor(green),
    setLineWidth(border),
    rectangle(border / 2, border / 2, width - border, height - border),
    stroke(),
    ...drawText(font.encodeText(label), {
      font: fontName, size: fontSize, color: green, x: Math.min(4, width / 4),
      y: (height - font.heightAtSize(fontSize, { descender: false })) / 2,
      rotate: radians(0), xSkew: radians(0), ySkew: radians(0),
    }),
  ], { BBox: [0, 0, boxWidth, boxHeight], Resources: { Font: { SignatureLabel: font.ref } } }));
  return { appearance, endX, endY };
}

function addSignature(pdf, form, page, name, { x, y, width, height, rotate }, font, fontSize) {
  const context = pdf.context;
  const field = context.obj({ FT: 'Sig', T: PDFHexString.fromText(name), Kids: [] });
  const ref = context.register(field);
  const { appearance, endX, endY } = signatureAppearance(pdf, font, name, width, height, rotate, fontSize);
  const widget = context.obj({
    Type: 'Annot', Subtype: 'Widget', Parent: ref, P: page.ref, F: 4,
    Rect: [x + Math.min(0, endX), y + Math.min(0, endY), x + Math.max(0, endX), y + Math.max(0, endY)],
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

function setCheckboxExportValue(checkbox, value) {
  if (value === 'Yes') return;
  const [widget] = checkbox.acroField.getWidgets();
  const current = widget.getOnValue();
  const replacement = PDFName.of(value.replaceAll('#', '#23'));
  for (const appearance of Object.values(widget.getAppearances())) {
    if (!(appearance instanceof PDFDict) || !appearance.has(current)) continue;
    appearance.set(replacement, appearance.get(current));
    appearance.delete(current);
  }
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
  let signatureFont;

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

    if (field.kind === 'signature') {
      signatureFont ??= await pdf.embedFont(StandardFonts.Helvetica);
      const fontSize = (field.fontSize ?? 11) / (viewport.userUnit ?? 1);
      if (adobeSign) {
        const input = form.createTextField(name);
        input.addToPage(page, { ...position, borderWidth: 0 });
        input.setFontSize(fontSize);
        const widget = input.acroField.getWidgets()[0];
        const { appearance } = signatureAppearance(pdf, signatureFont, label,
          position.width, position.height, position.rotate, fontSize);
        widget.setNormalAppearance(appearance);
        setFieldProperties(input.acroField.dict, field);
      } else {
        setFieldProperties(addSignature(pdf, form, page, name, position, signatureFont, fontSize), field);
      }
    } else if (field.kind === 'text') {
      const input = form.createTextField(name);
      input.addToPage(page, position);
      setFieldProperties(input.acroField.dict, field);
    } else if (field.kind === 'checkbox') {
      const value = (field.option ?? 'Yes').trim();
      if (!/^[ -~]+$/.test(value) || value === 'Off') {
        throw new Error('Export value của Checkbox "' + label + '" phải dùng ký tự ASCII, không để trống hoặc dùng "Off".');
      }
      const checkbox = form.createCheckBox(name);
      checkbox.addToPage(page, position);
      setCheckboxExportValue(checkbox, value);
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
