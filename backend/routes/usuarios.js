const express = require('express');
const pool = require('../db');
const auth = require('../middleware/auth');
const requireAdmin = require('../middleware/require-admin');

const router = express.Router();

router.use(auth);
router.use(requireAdmin);

router.get('/', async (req, res) => {
  try {
    const { rol, search, page = 1, pageSize = 8 } = req.query;
    const pageNumber = Math.max(1, Number(page));
    const size = Math.max(1, Number(pageSize));
    const offset = (pageNumber - 1) * size;

    let sql = `
      SELECT u.id, u.nombre, u.apellido, u.email, u.telefono, u.avatar_url, u.activo,
             r.nombre AS rol, u.creado_en, u.ultimo_login
      FROM usuarios u
      JOIN roles r ON r.id = u.rol_id
      WHERE 1 = 1
    `;
    const params = [];

    if (rol && rol !== 'Todos') {
      sql += ' AND r.nombre = ?';
      params.push(rol.toLowerCase());
    }

    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      sql += ' AND (u.nombre LIKE ? OR u.apellido LIKE ? OR u.email LIKE ?)';
      params.push(q, q, q);
    }

    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM (${sql}) AS filtered`, params);
    const total = Number(countRows[0]?.total || 0);

    const [rows] = await pool.execute(`${sql} ORDER BY u.creado_en DESC LIMIT ? OFFSET ?`, [...params, size, offset]);

    return res.json({
      data: rows,
      total,
      page: pageNumber,
      pageSize: size,
      totalPages: Math.max(1, Math.ceil(total / size))
    });
  } catch (error) {
    console.error('[usuarios GET]', error);
    return res.status(500).json({ message: 'Error al cargar usuarios.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT u.id, u.nombre, u.apellido, u.email, u.telefono, u.avatar_url, u.activo,
             r.nombre AS rol, u.creado_en, u.ultimo_login
      FROM usuarios u
      JOIN roles r ON r.id = u.rol_id
      WHERE u.id = ?
    `, [req.params.id]);

    if (!rows.length) return res.status(404).json({ message: 'Usuario no encontrado.' });
    return res.json(rows[0]);
  } catch (error) {
    console.error('[usuarios GET by id]', error);
    return res.status(500).json({ message: 'Error al buscar usuario.' });
  }
});

// El rol de un usuario ya registrado no se puede modificar (integridad referencial
// con las tablas atletas / entrenadores / administradores). Solo se permite
// activar o suspender la cuenta.
router.patch('/:id/activo', async (req, res) => {
  const id = Number(req.params.id);
  const { activo } = req.body;
  if (!Number.isInteger(id) || typeof activo !== 'boolean') {
    return res.status(400).json({ message: 'El estado de la cuenta no es válido.' });
  }
  if (id === Number(req.usuario.id) && !activo) {
    return res.status(409).json({ message: 'No puedes suspender tu propia cuenta.' });
  }
  try {
    const [result] = await pool.execute('UPDATE usuarios SET activo = ? WHERE id = ?', [activo, id]);
    if (!result.affectedRows) return res.status(404).json({ message: 'Usuario no encontrado.' });
    const [updated] = await pool.execute(`
      SELECT u.id, u.nombre, u.apellido, u.email, u.telefono, u.avatar_url, u.activo,
             r.nombre AS rol, u.creado_en, u.ultimo_login
      FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.id = ?
    `, [id]);
    return res.json(updated[0]);
  } catch (error) {
    console.error('[usuarios patch activo]', error);
    return res.status(500).json({ message: 'Error al actualizar estado.' });
  }
});

router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (id === Number(req.usuario.id)) {
    return res.status(409).json({ message: 'No puedes eliminar tu propia cuenta.' });
  }

  /**
   * Un usuario con historial (asistencias, sesiones dictadas, noticias o
   * eventos publicados, reservas o pedidos de recursos) no se borra: se
   * perderían datos de los reportes. En ese caso se sugiere suspenderlo.
   * Si no tiene historial, se borran en una transacción su perfil de
   * atleta/entrenador y la cuenta.
   */
  let connection;
  try {
    connection = await pool.getConnection();
    const [[usuario]] = await connection.execute('SELECT id FROM usuarios WHERE id = ?', [id]);
    if (!usuario) return res.status(404).json({ message: 'Usuario no encontrado.' });

    const [[historial]] = await connection.execute(`
      SELECT
        (SELECT COUNT(*) FROM asistencias x JOIN atletas a ON a.id = x.atleta_id WHERE a.usuario_id = ?) AS asistencias,
        (SELECT COUNT(*) FROM sesiones s JOIN entrenadores e ON e.id = s.entrenador_id WHERE e.usuario_id = ?) AS sesiones,
        (SELECT COUNT(*) FROM noticias WHERE creado_por = ?) AS noticias,
        (SELECT COUNT(*) FROM eventos WHERE creado_por = ?) AS eventos,
        (SELECT COUNT(*) FROM reservas WHERE usuario_id = ?) AS reservas,
        (SELECT COUNT(*) FROM solicitudes WHERE usuario_id = ?) AS solicitudes`,
      [id, id, id, id, id, id]);

    const motivos = [];
    if (historial.asistencias) motivos.push(`${historial.asistencias} asistencias registradas`);
    if (historial.sesiones)    motivos.push(`${historial.sesiones} sesiones de entrenamiento`);
    if (historial.noticias)    motivos.push(`${historial.noticias} noticias publicadas`);
    if (historial.eventos)     motivos.push(`${historial.eventos} eventos creados`);
    if (historial.reservas)    motivos.push(`${historial.reservas} reservas`);
    if (historial.solicitudes) motivos.push(`${historial.solicitudes} solicitudes de recursos`);
    if (motivos.length) {
      return res.status(409).json({
        message: `No se puede eliminar porque tiene historial en el club (${motivos.join(', ')}). Para quitarle el acceso, usá "Suspender".`,
        code: 'USUARIO_CON_HISTORIAL'
      });
    }

    await connection.beginTransaction();
    await connection.execute('DELETE FROM refresh_tokens WHERE usuario_id = ?', [id]);
    await connection.execute('DELETE FROM atletas WHERE usuario_id = ?', [id]);
    await connection.execute('DELETE FROM entrenadores WHERE usuario_id = ?', [id]);
    await connection.execute('DELETE FROM usuarios WHERE id = ?', [id]);
    await connection.commit();
    return res.json({ message: 'Usuario eliminado.' });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('[usuarios delete]', error);
    return res.status(500).json({ message: 'Error al eliminar usuario.' });
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;
