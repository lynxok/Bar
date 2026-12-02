const fs = require('fs');
const widepos = require('./widepos.cjs');

const MAX_IMPORT_BYTES = 300 * 1024 * 1024;

// Registro extensible: cada sistema POS nuevo se agrega acá implementando
// { id, name, description, extensions, supports, inspect(filePath) }.
const IMPORTERS = [widepos];
const BY_ID = new Map(IMPORTERS.map(imp => [imp.id, imp]));

function listImporters() {
  return IMPORTERS.map(({ id, name, description, extensions, supports }) => ({
    id,
    name,
    description,
    extensions,
    supports,
  }));
}

function getImporter(importerId) {
  const imp = BY_ID.get(String(importerId || ''));
  if (!imp) throw new Error(`Sistema importador no soportado: ${importerId}`);
  return imp;
}

function inspectImportFile(importerId, filePath) {
  const imp = getImporter(importerId);
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('Ruta de archivo inválida.');
  }
  const st = fs.statSync(filePath);
  if (!st.isFile()) throw new Error('El elemento seleccionado no es un archivo.');
  if (st.size > MAX_IMPORT_BYTES) throw new Error('El archivo supera el límite de 300 MB.');
  return imp.inspect(filePath);
}

module.exports = {
  listImporters,
  getImporter,
  inspectImportFile,
};
