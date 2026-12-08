const {
  Document, Packer, Paragraph, TextRun, AlignmentType, LevelFormat, Footer, Header, PageNumber, TabStopType,
} = require('docx');
const { aRuns } = require('./marcado');

const FUENTE = 'Verdana';
const TAM = 19; // 9,5 pt (en medios puntos)
const SEPARACION = 120; // 6 pt entre párrafos

const runsDocx = (x, extra = {}) =>
  aRuns(x).map((r) => new TextRun({ text: r.texto, bold: r.negrita || extra.bold, italics: r.cursiva, font: FUENTE, size: extra.size || TAM }));

/** Word (.docx) del contrato a partir de los bloques de la plantilla. Devuelve un Buffer. */
async function aDocx(bloques, { titulo = 'Contrato de colaboración empresarial', encabezado = '', pie = '' } = {}) {
  const hijos = [];

  for (const bl of bloques) {
    switch (bl.t) {
      case 'titulo':
        hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, keepNext: true, children: runsDocx(bl.x, { bold: true, size: 26 }) }));
        break;
      case 'sub':
        hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: runsDocx(bl.x, { bold: true, size: 22 }) }));
        break;
      case 'p':
        hijos.push(new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: bl.junto ? 40 : SEPARACION },
          keepNext: Boolean(bl.junto),
          children: runsDocx(bl.x),
        }));
        break;
      case 'li': {
        const izq = 720 + bl.nivel * 360;
        if (bl.marca === null) {
          hijos.push(new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 80 },
            numbering: { reference: 'vinetas', level: bl.nivel },
            children: runsDocx(bl.x),
          }));
        } else {
          hijos.push(new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 80 },
            indent: { left: izq, hanging: 360 },
            tabStops: [{ type: TabStopType.LEFT, position: izq }],
            children: [new TextRun({ text: `${bl.marca}\t`, font: FUENTE, size: TAM }), ...runsDocx(bl.x)],
          }));
        }
        break;
      }
      case 'firma':
        hijos.push(new Paragraph({ spacing: { before: 720, after: 0 }, keepNext: true, keepLines: true, children: [new TextRun({ text: '______________________________________', font: FUENTE, size: TAM })] }));
        bl.lineas.forEach((l, i) => hijos.push(new Paragraph({
          spacing: { after: 0 },
          keepNext: i < bl.lineas.length - 1,
          keepLines: true,
          children: runsDocx(l),
        })));
        break;
      case 'anexo':
        hijos.push(new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: runsDocx('ANEXO TÉCNICO', { bold: true, size: 26 }) }));
        hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, children: runsDocx('Métodos y Criterios de Liquidación y Reparto de Utilidades o Rendimientos', { bold: true, size: 22 }) }));
        hijos.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: runsDocx('[Escriba aquí el anexo que aplica a este cliente. Si no aplica, elimine esta página.]') }));
        break;
      default:
        break;
    }
  }

  const doc = new Document({
    creator: 'GoldMetals',
    title: titulo,
    styles: { default: { document: { run: { font: FUENTE, size: TAM } } } },
    numbering: {
      config: [{
        reference: 'vinetas',
        levels: [
          { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
          { level: 1, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 360 } } } },
        ],
      }],
    },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1500, bottom: 1300, left: 1300, right: 1300, header: 600, footer: 500 } } },
      headers: {
        default: new Header({
          children: [new Paragraph({
            spacing: { after: 200 },
            children: [new TextRun({ text: encabezado, bold: true, font: 'Arial', size: 36, color: '555555' })],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 60 },
            children: [new TextRun({ text: pie, font: FUENTE, size: 16, color: '999999' })],
          }), new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: 'Contrato de Colaboración Empresarial — Página ', font: FUENTE, size: 16, color: '666666' }),
              new TextRun({ children: [PageNumber.CURRENT], font: FUENTE, size: 16, color: '666666' }),
              new TextRun({ text: ' de ', font: FUENTE, size: 16, color: '666666' }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FUENTE, size: 16, color: '666666' }),
            ],
          })],
        }),
      },
      children: hijos,
    }],
  });
  return Packer.toBuffer(doc);
}

module.exports = { aDocx };
