const db = require('../config/db');
const env = require('../config/env');
const { NotFoundError } = require('../errors');

const RE_IDENT = /^[a-z_][a-z0-9_]*$/;

/** Los nombres de tabla y columna salen del código, nunca del usuario; aun así se validan. */
function ident(nombre) {
  if (!RE_IDENT.test(nombre)) throw new Error(`Identificador no válido: ${nombre}`);
  return nombre;
}

/** Convierte { campo: valor | ci(valor) | ne(valor) } en "WHERE ..." con parámetros ($1, $2, ...). */
function construirWhere(where = {}) {
  const condiciones = [];
  const valores = [];
  for (const [campo, cond] of Object.entries(where)) {
    const col = ident(campo);
    if (cond && typeof cond === 'object' && cond.__op === 'ci') {
      valores.push(String(cond.valor).trim().toLowerCase());
      condiciones.push(`lower(btrim(${col})) = $${valores.length}`);
    } else if (cond && typeof cond === 'object' && cond.__op === 'ne') {
      if (cond.valor == null) {
        condiciones.push(`${col} IS NOT NULL`);
      } else {
        valores.push(cond.valor);
        condiciones.push(`${col} IS DISTINCT FROM $${valores.length}`);
      }
    } else if (cond && typeof cond === 'object' && cond.__op === 'en') {
      // Lista vacía = no coincide nada (ANY de un arreglo vacío es falso).
      valores.push(cond.valores);
      condiciones.push(`${col} = ANY($${valores.length})`);
    } else if (cond && typeof cond === 'object' && cond.__op === 'gte') {
      valores.push(cond.valor);
      condiciones.push(`${col} >= $${valores.length}`);
    } else if (cond === null) {
      condiciones.push(`${col} IS NULL`);
    } else {
      valores.push(cond);
      condiciones.push(`${col} = $${valores.length}`);
    }
  }
  return { sql: condiciones.length ? ` WHERE ${condiciones.join(' AND ')}` : '', valores };
}

/**
 * Modelo sobre PostgreSQL. Misma interfaz que MemoryModel, así los services no cambian.
 * Con idCampo = null (tablas puente como rol_permiso) no hay findById/update/remove.
 */
class PgModel {
  constructor(tabla, { idCampo } = {}) {
    this.nombre = tabla;
    this.idCampo = idCampo ? ident(idCampo) : null;
    this.tabla = `"${env.DB_SCHEMA}"."${ident(tabla)}"`;
  }

  _exigirId() {
    if (!this.idCampo) throw new Error(`${this.nombre}: esta tabla no tiene una columna id única`);
  }

  async findAll(where) {
    const { sql, valores } = construirWhere(where);
    const orden = this.idCampo ? ` ORDER BY ${this.idCampo}` : '';
    return (await db.query(`SELECT * FROM ${this.tabla}${sql}${orden}`, valores)).rows;
  }

  async findById(id) {
    this._exigirId();
    if (id === null || id === undefined || !/^\d+$/.test(String(id))) return null;
    const r = await db.query(`SELECT * FROM ${this.tabla} WHERE ${this.idCampo} = $1`, [id]);
    return r.rows[0] || null;
  }

  async findOne(where) {
    const { sql, valores } = construirWhere(where);
    const r = await db.query(`SELECT * FROM ${this.tabla}${sql} LIMIT 1`, valores);
    return r.rows[0] || null;
  }

  async create(datos) {
    const campos = Object.keys(datos).filter((k) => datos[k] !== undefined);
    if (!campos.length) {
      return (await db.query(`INSERT INTO ${this.tabla} DEFAULT VALUES RETURNING *`)).rows[0];
    }
    const columnas = campos.map(ident).join(', ');
    const marcas = campos.map((_, i) => `$${i + 1}`).join(', ');
    const r = await db.query(
      `INSERT INTO ${this.tabla} (${columnas}) VALUES (${marcas}) RETURNING *`,
      campos.map((k) => datos[k]),
    );
    return r.rows[0];
  }

  /**
   * Inserta VARIAS filas en una sola consulta (un solo viaje a la base, no uno por fila). Todas deben traer los mismos campos.
   * Devuelve las filas creadas.
   */
  async createMany(filas) {
    if (!filas.length) return [];
    const campos = Object.keys(filas[0]).filter((k) => filas[0][k] !== undefined);
    const columnas = campos.map(ident).join(', ');
    const valores = [];
    const grupos = filas.map((f) => `(${campos.map((k) => `$${valores.push(f[k])}`).join(', ')})`);
    const r = await db.query(`INSERT INTO ${this.tabla} (${columnas}) VALUES ${grupos.join(', ')} RETURNING *`, valores);
    return r.rows;
  }

  /** Actualiza TODAS las filas que cumplan el filtro en una sola consulta. Devuelve cuántas cambió. Exige un filtro. */
  async updateWhere(where, cambios) {
    const campos = Object.keys(cambios).filter((k) => k !== this.idCampo && cambios[k] !== undefined);
    if (!campos.length) return 0;
    const { sql, valores: valoresWhere } = construirWhere(where);
    if (!sql) throw new Error(`${this.nombre}: updateWhere necesita al menos una condición`);
    // Los parámetros del SET van primero; los del WHERE se renumeran detrás.
    const sets = campos.map((k, i) => `${ident(k)} = $${i + 1}`).join(', ');
    const donde = sql.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + campos.length}`);
    const r = await db.query(`UPDATE ${this.tabla} SET ${sets}${donde}`, [...campos.map((k) => cambios[k]), ...valoresWhere]);
    return r.rowCount;
  }

  async update(id, cambios) {
    this._exigirId();
    // El id nunca se modifica
    const campos = Object.keys(cambios).filter((k) => k !== this.idCampo && cambios[k] !== undefined);
    if (!campos.length) {
      const actual = await this.findById(id);
      if (!actual) throw new NotFoundError(`${this.nombre}: no existe el registro ${id}`);
      return actual;
    }
    const sets = campos.map((k, i) => `${ident(k)} = $${i + 1}`).join(', ');
    const valores = [...campos.map((k) => cambios[k]), id];
    const r = await db.query(
      `UPDATE ${this.tabla} SET ${sets} WHERE ${this.idCampo} = $${valores.length} RETURNING *`,
      valores,
    );
    if (!r.rows[0]) throw new NotFoundError(`${this.nombre}: no existe el registro ${id}`);
    return r.rows[0];
  }

  async remove(id) {
    this._exigirId();
    const r = await db.query(`DELETE FROM ${this.tabla} WHERE ${this.idCampo} = $1`, [id]);
    if (r.rowCount === 0) throw new NotFoundError(`${this.nombre}: no existe el registro ${id}`);
  }

  /** Elimina los registros que cumplan el filtro. Exige un filtro para no vaciar la tabla por error. */
  async removeWhere(where) {
    const { sql, valores } = construirWhere(where);
    if (!sql) throw new Error(`${this.nombre}: removeWhere necesita al menos una condición`);
    return (await db.query(`DELETE FROM ${this.tabla}${sql}`, valores)).rowCount;
  }

  /**
   * Suma una columna agrupando por otras, EN la base: devuelve una fila por grupo ({ ...campos, total }) en vez de traer todas las filas.
   *   Movimiento.sumarPor(['id_insumo', 'tipo_movimiento'], 'cantidad', { estado: 'VIGENTE' })
   */
  async sumarPor(campos, campoSuma, where) {
    const grupo = campos.map(ident).join(', ');
    const { sql, valores } = construirWhere(where);
    const r = await db.query(`SELECT ${grupo}, COALESCE(SUM(${ident(campoSuma)}), 0) AS total FROM ${this.tabla}${sql} GROUP BY ${grupo}`, valores);
    return r.rows.map((f) => ({ ...f, total: Number(f.total) })); // NUMERIC llega como texto
  }

  async count(where) {
    const { sql, valores } = construirWhere(where);
    const r = await db.query(`SELECT count(*)::int AS n FROM ${this.tabla}${sql}`, valores);
    return r.rows[0].n;
  }
}

module.exports = PgModel;
module.exports.construirWhere = construirWhere; // se exporta para probar el SQL que se arma
