const PDFDocument = require('pdfkit');
const { aRuns } = require('./marcado');

const MARGEN = 62;
const TAM = 10;
const INTERLINEA = 2;

const fuenteDe = (r, negritaForzada) => {
  if (r.negrita || negritaForzada) return 'Helvetica-Bold';
  if (r.cursiva) return 'Helvetica-Oblique';
  return 'Helvetica';
};

/** PDF del contrato a partir de los bloques de la plantilla (el anexo no va: solo está en el Word). Devuelve un Buffer. */
function aPdf(bloques, { titulo = 'Contrato de colaboración empresarial', encabezado = '', pie = '' } = {}) {
  return new Promise((resolver, rechazar) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margins: { top: MARGEN + 28, bottom: MARGEN + 10, left: MARGEN, right: MARGEN },
      bufferPages: true,
      info: { Title: titulo, Author: 'GoldMetals' },
    });
    const trozos = [];
    doc.on('data', (t) => trozos.push(t));
    doc.on('end', () => resolver(Buffer.concat(trozos)));
    doc.on('error', rechazar);

    const ancho = doc.page.width - MARGEN * 2;
    const fondo = () => doc.page.height - doc.page.margins.bottom;
    const asegurarEspacio = (alto) => {
      if (doc.y + alto > fondo()) doc.addPage();
    };

    /** Escribe un texto con negrillas/cursivas; x/ancho permiten sangrías. */
    const escribir = (x, { negrita = false, size = TAM, align = 'left', izq = MARGEN, ancho: w = ancho, despues = 6, y } = {}) => {
      // pdfkit pierde el espacio que queda pegado a un cambio de negrilla cuando el trozo es largo: el espacio de cada
      // frontera se escribe como un trozo aparte (así sí se conserva).
      const runs = [];
      for (const r of aRuns(x)) {
        const m = /^( *)([\s\S]*?)( *)$/.exec(r.texto);
        if (m[1]) runs.push({ ...r, texto: m[1] });
        if (m[2]) runs.push({ ...r, texto: m[2] });
        if (m[3]) runs.push({ ...r, texto: m[3] });
      }
      runs.forEach((r, i) => {
        doc.font(fuenteDe(r, negrita)).fontSize(size);
        const op = { continued: i < runs.length - 1, align, width: w, lineGap: INTERLINEA };
        if (i === 0) doc.text(r.texto, izq, y === undefined ? doc.y : y, op);
        else doc.text(r.texto, op);
      });
      doc.moveDown(0).y += despues;
      doc.x = MARGEN;
    };

    for (const bl of bloques) {
      switch (bl.t) {
        case 'titulo':
          escribir(bl.x, { negrita: true, size: 13, align: 'center', despues: 3 });
          break;
        case 'sub':
          escribir(bl.x, { negrita: true, size: 11, align: 'center', despues: 14 });
          break;
        case 'p':
          asegurarEspacio(bl.junto ? 48 : 34);
          escribir(bl.x, { despues: bl.junto ? 2 : 6 });
          break;
        case 'li': {
          const sangria = 22 + bl.nivel * 18;
          asegurarEspacio(34);
          const y = doc.y;
          doc.font('Helvetica').fontSize(TAM).text(bl.marca === null ? '•' : bl.marca, MARGEN + sangria - 16, y, { lineBreak: false, width: 16 });
          escribir(bl.x, { izq: MARGEN + sangria, ancho: ancho - sangria, despues: 4, y });
          break;
        }
        case 'firma':
          asegurarEspacio(110);
          doc.y += 36;
          doc.moveTo(MARGEN, doc.y).lineTo(MARGEN + 230, doc.y).lineWidth(0.7).stroke();
          doc.y += 4;
          bl.lineas.forEach((l) => escribir(l, { align: 'left', despues: 0 }));
          doc.y += 6;
          break;
        default:
          break; // el anexo solo va en el Word
      }
    }

    // Pie de página con el número (se escribe al final, cuando ya se sabe cuántas páginas hay).
    const rango = doc.bufferedPageRange();
    for (let i = 0; i < rango.count; i += 1) {
      doc.switchToPage(rango.start + i);
      const margenAbajo = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font('Helvetica-Bold').fontSize(18).fillColor('#555555').text(encabezado, MARGEN, 30, { width: ancho, align: 'left', lineBreak: false });
      doc.font('Helvetica').fontSize(7.5).fillColor('#999999').text(pie, MARGEN, doc.page.height - 50, { width: ancho, align: 'left', lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor('#666666')
        .text(`Contrato de Colaboración Empresarial — Página ${i + 1} de ${rango.count}`, MARGEN, doc.page.height - 36, { width: ancho, align: 'center', lineBreak: false });
      doc.page.margins.bottom = margenAbajo;
      doc.fillColor('black');
    }
    doc.end();
  });
}

module.exports = { aPdf };
