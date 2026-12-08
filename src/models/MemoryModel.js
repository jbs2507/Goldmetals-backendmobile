const { NotFoundError } = require('../errors');

const norm = (v) => String(v).trim().toLowerCase();
const aMs = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime()); // fechas: Date, ISO o "AAAA-MM-DD"

/** ¿La fila cumple el filtro { campo: valor | ci(valor) | ne(valor) }? Mismas reglas que PgModel. */
function coincide(fila, where = {}) {
  return Object.entries(where).every(([campo, cond]) => {
    const v = fila[campo];
    if (cond && typeof cond === 'object' && cond.__op === 'ci') return v != null && norm(v) === norm(cond.valor);
    if (cond && typeof cond === 'object' && cond.__op === 'ne') {
      return cond.valor == null ? v != null : v == null || String(v) !== String(cond.valor);
    }
    if (cond && typeof cond === 'object' && cond.__op === 'en') return v != null && cond.valores.some((x) => String(x) === String(v));
    if (cond && typeof cond === 'object' && cond.__op === 'gte') return v != null && aMs(v) >= aMs(cond.valor);
    if (cond === null) return v == null;
    return v != null && String(v) === String(cond);
  });
}

/**
 * Modelo en memoria: simula una tabla sin base de datos (desarrollo rápido y pruebas).
 * Tiene la misma interfaz asíncrona que PgModel, así los services no cambian de un modo a otro.
 *
 *   const Cliente = new MemoryModel('clientes', { idCampo: 'id_cliente', semilla: [...] });
 *   await Cliente.findOne({ nombre: ci('Acme') });
 */
class MemoryModel {
  constructor(nombre, { idCampo = 'id', semilla = [] } = {}) {
    this.nombre = nombre;
    this.idCampo = idCampo;
    this._semilla = semilla;
    this.reset();
  }

  /** Vuelve a los datos iniciales (útil en pruebas). */
  reset() {
    this._filas = this._semilla.map((f) => structuredClone(f));
    this._siguienteId = this._filas.reduce((max, f) => Math.max(max, Number(f[this.idCampo]) || 0), 0) + 1;
  }

  async findAll(where) {
    return this._filas.filter((f) => coincide(f, where)).map((f) => structuredClone(f));
  }

  async findById(id) {
    const fila = this._filas.find((f) => String(f[this.idCampo]) === String(id));
    return fila ? structuredClone(fila) : null;
  }

  async findOne(where) {
    const fila = this._filas.find((f) => coincide(f, where));
    return fila ? structuredClone(fila) : null;
  }

  /** Crea un registro con id autoincremental (como IDENTITY). */
  async create(datos) {
    const fila = { ...structuredClone(datos), [this.idCampo]: this._siguienteId++ };
    this._filas.push(fila);
    return structuredClone(fila);
  }

  /** Crea varias filas de una vez (en PostgreSQL es una sola consulta). */
  async createMany(filas) {
    const creadas = [];
    for (const f of filas) creadas.push(await MemoryModel.prototype.create.call(this, f));
    return creadas;
  }

  /** Actualiza todas las filas que cumplan el filtro. Devuelve cuántas cambió. */
  async updateWhere(where, cambios) {
    let n = 0;
    this._filas = this._filas.map((f) => {
      if (!coincide(f, where)) return f;
      n += 1;
      return { ...f, ...structuredClone(cambios), [this.idCampo]: f[this.idCampo] };
    });
    return n;
  }

  async update(id, cambios) {
    const i = this._filas.findIndex((f) => String(f[this.idCampo]) === String(id));
    if (i === -1) throw new NotFoundError(`${this.nombre}: no existe el registro ${id}`);
    // El id nunca se modifica
    this._filas[i] = { ...this._filas[i], ...structuredClone(cambios), [this.idCampo]: this._filas[i][this.idCampo] };
    return structuredClone(this._filas[i]);
  }

  async remove(id) {
    const i = this._filas.findIndex((f) => String(f[this.idCampo]) === String(id));
    if (i === -1) throw new NotFoundError(`${this.nombre}: no existe el registro ${id}`);
    this._filas.splice(i, 1);
  }

  /** Elimina todos los registros que cumplan el filtro. Devuelve cuántos borró. */
  async removeWhere(where) {
    const antes = this._filas.length;
    this._filas = this._filas.filter((f) => !coincide(f, where));
    return antes - this._filas.length;
  }

  /** Igual que PgModel.sumarPor: una fila por grupo con el total de la columna sumada. */
  async sumarPor(campos, campoSuma, where) {
    const grupos = new Map();
    for (const f of this._filas) {
      if (!coincide(f, where)) continue;
      const clave = JSON.stringify(campos.map((c) => f[c]));
      const g = grupos.get(clave) || { ...Object.fromEntries(campos.map((c) => [c, f[c]])), total: 0 };
      g.total += Number(f[campoSuma]) || 0;
      grupos.set(clave, g);
    }
    return [...grupos.values()];
  }

  async count(where) {
    return this._filas.filter((f) => coincide(f, where)).length;
  }
}

module.exports = MemoryModel;
