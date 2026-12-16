const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const auth = require('../middleware/auth');
const requireEntrenador = require('../middleware/require-entrenador');

const router = express.Router();
router.use(auth, requireEntrenador);
const absenceReasons = new Set(['Médico', 'Fuerza Mayor', 'Ausente con prev. aviso', 'Día de estudio', 'Otro', 'Injustificado']);

router.get('/perfil', async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT e.id, e.usuario_id, e.deporte_id, e.especialidad, e.licencia, e.fecha_ingreso,
             u.nombre, u.apellido, u.email, u.telefono, d.nombre AS deporte
      FROM entrenadores e
      JOIN usuarios u ON u.id = e.usuario_id
      JOIN deportes d ON d.id = e.deporte_id
      WHERE e.usuario_id = ? AND u.activo = TRUE
      LIMIT 1
    `, [req.usuario.id]);
    if (!rows.length) return res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });
    return res.json(rows[0]);
  } catch (error) {
    console.error('[entrenador GET /perfil]', error);
    return res.status(500).json({ message: 'No se pudo cargar el perfil de entrenador.' });
  }
});

router.put('/perfil', async (req, res) => {
  const { nombre, apellido, email, telefono, password_actual, password_nueva } = req.body;
  const normalizedName = String(nombre || '').trim();
  const normalizedSurname = String(apellido || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedPhone = String(telefono || '').trim();

  if (!normalizedName || normalizedName.length > 60 || !normalizedSurname || normalizedSurname.length > 60) {
    return res.status(400).json({ message: 'Nombre y apellido son obligatorios y no pueden superar los 60 caracteres.' });
  }
  if (normalizedEmail.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ message: 'Ingresá un correo electrónico válido.' });
  }
  if (normalizedPhone.length > 20) {
    return res.status(400).json({ message: 'El teléfono supera el largo permitido.' });
  }
  if (password_nueva && (!password_actual || String(password_nueva).length < 6)) {
    return res.status(400).json({ message: 'Para cambiar la contraseña, ingresá la actual y una nueva de al menos 6 caracteres.' });
  }

  let connection;
  let transactionStarted = false;
  try {
    const coach = await findCoach(req.usuario.id);
    if (!coach) return res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    if (password_nueva) {
      const [users] = await connection.execute(
        'SELECT password_hash FROM usuarios WHERE id = ?',
        [coach.usuario_id]
      );
      if (!users.length || !await bcrypt.compare(String(password_actual), users[0].password_hash)) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(401).json({ message: 'La contraseña actual no es correcta.' });
      }
      const passwordHash = await bcrypt.hash(String(password_nueva), 12);
      await connection.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [passwordHash, coach.usuario_id]);
    }

    await connection.execute(
      'UPDATE usuarios SET nombre = ?, apellido = ?, email = ?, telefono = ? WHERE id = ?',
      [normalizedName, normalizedSurname, normalizedEmail, normalizedPhone || null, coach.usuario_id]
    );

    await connection.commit();
    transactionStarted = false;
    return res.json({ message: 'Perfil actualizado correctamente.' });
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback();
    console.error('[entrenador PUT /perfil]', error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Ya existe un usuario registrado con ese correo electrónico.' });
    }
    return res.status(500).json({ message: 'No se pudo actualizar el perfil de entrenador.' });
  } finally {
    if (connection) connection.release();
  }
});

async function findCoach(userId) {
  const [rows] = await pool.execute(`
    SELECT e.id, e.deporte_id, e.especialidad, e.licencia, e.fecha_ingreso,
           u.id AS usuario_id, u.nombre, u.apellido, u.email, u.telefono,
           d.nombre AS deporte
    FROM entrenadores e
    JOIN usuarios u ON u.id = e.usuario_id
    JOIN deportes d ON d.id = e.deporte_id
    WHERE e.usuario_id = ? AND u.activo = TRUE
    LIMIT 1
  `, [userId]);
  return rows[0] || null;
}

async function getCoachOrRespond(req, res) {
  try {
    const coach = await findCoach(req.usuario.id);
    if (!coach) {
      res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });
      return null;
    }
    return coach;
  } catch (error) {
    console.error('[entrenador perfil]', error);
    res.status(500).json({ message: 'No se pudo cargar el perfil de entrenador.' });
    return null;
  }
}

function normalizeDateTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${value.replace('T', ' ')}:00`;
}

function validateSession(body, deporteId) {
  const titulo = String(body.titulo || '').trim();
  const fechaHora = normalizeDateTime(body.fecha_hora);
  const duracion = Number(body.duracion_min || 90);
  const categoriaId = body.categoria_id ? Number(body.categoria_id) : null;
  const instalacionId = body.instalacion_id ? Number(body.instalacion_id) : null;

  if (!titulo || titulo.length > 120 || !fechaHora || !Number.isInteger(duracion) || duracion < 15 || duracion > 360) {
    return { error: 'Indica un título, fecha y duración válida (entre 15 y 360 minutos).' };
  }
  if (categoriaId !== null && (!Number.isInteger(categoriaId) || categoriaId <= 0)) {
    return { error: 'La categoría seleccionada no es válida.' };
  }
  if (instalacionId !== null && (!Number.isInteger(instalacionId) || instalacionId <= 0)) {
    return { error: 'La instalación seleccionada no es válida.' };
  }
  return {
    values: {
      titulo,
      descripcion: String(body.descripcion || '').trim() || null,
      fechaHora,
      duracion,
      categoriaId,
      instalacionId,
      deporteId
    }
  };
}

async function validateSessionRelations(connection, values) {
  if (values.categoriaId) {
    const [categories] = await connection.execute(
      'SELECT id FROM categorias WHERE id = ? AND deporte_id = ?',
      [values.categoriaId, values.deporteId]
    );
    if (!categories.length) return 'La categoría no pertenece a tu disciplina.';
  }
  if (values.instalacionId) {
    const [facilities] = await connection.execute(
      'SELECT id FROM instalaciones WHERE id = ? AND activa = TRUE',
      [values.instalacionId]
    );
    if (!facilities.length) return 'La instalación no existe o no está disponible.';
  }
  return null;
}

async function findOwnedSession(sessionId, coachId) {
  const [rows] = await pool.execute(
    'SELECT id, deporte_id, categoria_id FROM sesiones WHERE id = ? AND entrenador_id = ?',
    [sessionId, coachId]
  );
  return rows[0] || null;
}

router.get('/dashboard', async (req, res) => {
  try {
    const coach = await findCoach(req.usuario.id);
    if (!coach) return res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });

    const [[athletes]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM atletas a JOIN usuarios u ON u.id = a.usuario_id
       WHERE a.entrenador_id = ? AND a.estado_medico <> 'no_apto' AND u.activo = TRUE`,
      [coach.id]
    );
    const [[sessions]] = await pool.execute(
      `SELECT COUNT(*) AS total,
       SUM(CASE WHEN estado = 'programada' AND fecha_hora >= NOW() THEN 1 ELSE 0 END) AS proximas
       FROM sesiones WHERE entrenador_id = ?`,
      [coach.id]
    );
    const [upcoming] = await pool.execute(`
      SELECT s.id, s.titulo, s.fecha_hora, s.duracion_min, s.estado,
             c.nombre AS categoria, i.nombre AS instalacion
      FROM sesiones s
      LEFT JOIN categorias c ON c.id = s.categoria_id
      LEFT JOIN instalaciones i ON i.id = s.instalacion_id
      WHERE s.entrenador_id = ? AND s.fecha_hora >= NOW() AND s.estado <> 'cancelada'
      ORDER BY s.fecha_hora LIMIT 5
    `, [coach.id]);
    const [completed] = await pool.execute(`
      SELECT s.id, s.titulo, s.fecha_hora, s.duracion_min, s.estado,
             c.nombre AS categoria, i.nombre AS instalacion
      FROM sesiones s
      LEFT JOIN categorias c ON c.id = s.categoria_id
      LEFT JOIN instalaciones i ON i.id = s.instalacion_id
      WHERE s.entrenador_id = ? AND s.fecha_hora < NOW() AND s.estado = 'finalizada'
      ORDER BY s.fecha_hora DESC LIMIT 5
    `, [coach.id]);

    return res.json({
      entrenador: coach,
      resumen: { atletas: Number(athletes.total || 0), sesiones: Number(sessions.total || 0), proximas: Number(sessions.proximas || 0) },
      entrenamientos: [...upcoming, ...completed]
    });
  } catch (error) {
    console.error('[entrenador dashboard]', error);
    return res.status(500).json({ message: 'No se pudo cargar el panel del entrenador.' });
  }
});

router.get('/atletas', async (req, res) => {
  try {
    const coach = await findCoach(req.usuario.id);
    if (!coach) return res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });
    const [rows] = await pool.execute(`
      SELECT a.id, a.usuario_id, a.categoria_id, a.fecha_nacimiento, a.fecha_alta,
             a.posicion, a.estado_medico, u.nombre, u.apellido, u.email, u.telefono,
             c.nombre AS categoria
      FROM atletas a
      JOIN usuarios u ON u.id = a.usuario_id
      LEFT JOIN categorias c ON c.id = a.categoria_id
      WHERE a.entrenador_id = ? AND a.estado_medico <> 'no_apto' AND u.activo = TRUE
      ORDER BY c.nombre, u.apellido, u.nombre
    `, [coach.id]);
    return res.json(rows);
  } catch (error) {
    console.error('[entrenador atletas]', error);
    return res.status(500).json({ message: 'No se pudo cargar el plantel.' });
  }
});

router.get('/atletas/:id/asistencia', async (req, res) => {
  const coach = await getCoachOrRespond(req, res);
  if (!coach) return;
  const athleteId = Number(req.params.id);
  if (!Number.isInteger(athleteId) || athleteId <= 0) {
    return res.status(400).json({ message: 'El identificador del atleta no es válido.' });
  }

  try {
    const [athletes] = await pool.execute(`
      SELECT a.id FROM atletas a
      JOIN usuarios u ON u.id = a.usuario_id
      WHERE a.id = ? AND a.entrenador_id = ? AND a.estado_medico <> 'no_apto' AND u.activo = TRUE
    `, [athleteId, coach.id]);
    if (!athletes.length) return res.status(404).json({ message: 'Atleta no encontrado en tu plantel.' });

    const [[counts]] = await pool.execute(`
      SELECT COUNT(*) AS total_sesiones,
             SUM(CASE WHEN a.presente = TRUE THEN 1 ELSE 0 END) AS presentes,
             SUM(CASE WHEN a.presente = FALSE THEN 1 ELSE 0 END) AS ausencias,
             SUM(CASE WHEN a.presente = FALSE AND NULLIF(TRIM(a.observacion), '') IS NOT NULL
                       AND UPPER(TRIM(a.observacion)) <> 'INJUSTIFICADO' THEN 1 ELSE 0 END) AS justificadas,
             SUM(CASE WHEN a.presente = FALSE AND (NULLIF(TRIM(a.observacion), '') IS NULL
                       OR UPPER(TRIM(a.observacion)) = 'INJUSTIFICADO') THEN 1 ELSE 0 END) AS injustificadas
      FROM asistencias a
      JOIN sesiones s ON s.id = a.sesion_id
      WHERE a.atleta_id = ? AND s.entrenador_id = ?
        AND s.estado <> 'cancelada'
    `, [athleteId, coach.id]);
    const [records] = await pool.execute(`
      SELECT s.id AS sesion_id, s.titulo, s.fecha_hora, s.estado,
             a.presente, a.observacion
      FROM asistencias a
      JOIN sesiones s ON s.id = a.sesion_id
      WHERE a.atleta_id = ? AND s.entrenador_id = ?
        AND s.estado <> 'cancelada'
      ORDER BY s.fecha_hora DESC
      LIMIT 12
    `, [athleteId, coach.id]);

    const totalSesiones = Number(counts.total_sesiones || 0);
    const presentes = Number(counts.presentes || 0);
    return res.json({
      totalSesiones,
      presentes,
      ausencias: Number(counts.ausencias || 0),
      justificadas: Number(counts.justificadas || 0),
      injustificadas: Number(counts.injustificadas || 0),
      porcentajeAsistencia: totalSesiones ? Math.round((presentes / totalSesiones) * 100) : 0,
      registros: records.map(record => ({
        ...record,
        presente: Boolean(record.presente),
        observacion: record.observacion || ''
      }))
    });
  } catch (error) {
    console.error('[entrenador atleta asistencia GET]', error);
    return res.status(500).json({ message: 'No se pudo cargar el detalle de asistencia.' });
  }
});

router.get('/catalogos', async (req, res) => {
  try {
    const coach = await findCoach(req.usuario.id);
    if (!coach) return res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });
    const [categorias] = await pool.execute(
      'SELECT id, nombre FROM categorias WHERE deporte_id = ? ORDER BY nombre',
      [coach.deporte_id]
    );
    const [instalaciones] = await pool.execute(
      'SELECT id, nombre FROM instalaciones WHERE activa = TRUE ORDER BY nombre'
    );
    return res.json({ categorias, instalaciones });
  } catch (error) {
    console.error('[entrenador catalogos]', error);
    return res.status(500).json({ message: 'No se pudieron cargar las opciones de entrenamiento.' });
  }
});

router.get('/sesiones', async (req, res) => {
  try {
    const coach = await findCoach(req.usuario.id);
    if (!coach) return res.status(404).json({ message: 'No se encontró el perfil de entrenador.' });
    const [rows] = await pool.execute(`
      SELECT s.id, s.titulo, s.descripcion, s.fecha_hora, s.duracion_min, s.estado,
             s.categoria_id, s.instalacion_id, c.nombre AS categoria, i.nombre AS instalacion,
             (SELECT COUNT(*) FROM atletas a JOIN usuarios u ON u.id = a.usuario_id
              WHERE a.entrenador_id = s.entrenador_id AND a.deporte_id = s.deporte_id AND a.estado_medico <> 'no_apto' AND u.activo = TRUE
              AND (s.categoria_id IS NULL OR a.categoria_id = s.categoria_id)) AS total_atletas,
             (SELECT COUNT(*) FROM asistencias x WHERE x.sesion_id = s.id AND x.presente = TRUE) AS presentes
      FROM sesiones s
      LEFT JOIN categorias c ON c.id = s.categoria_id
      LEFT JOIN instalaciones i ON i.id = s.instalacion_id
      WHERE s.entrenador_id = ?
      ORDER BY s.fecha_hora DESC
    `, [coach.id]);
    return res.json(rows);
  } catch (error) {
    console.error('[entrenador sesiones GET]', error);
    return res.status(500).json({ message: 'No se pudieron cargar los entrenamientos.' });
  }
});

router.post('/sesiones', async (req, res) => {
  const coach = await getCoachOrRespond(req, res);
  if (!coach) return;
  const validation = validateSession(req.body, coach.deporte_id);
  if (validation.error) return res.status(400).json({ message: validation.error });
  const values = validation.values;
  let connection;
  try {
    connection = await pool.getConnection();
    const relationError = await validateSessionRelations(connection, values);
    if (relationError) return res.status(400).json({ message: relationError });
    const [result] = await connection.execute(`
      INSERT INTO sesiones (entrenador_id, deporte_id, categoria_id, instalacion_id, titulo, descripcion, fecha_hora, duracion_min)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [coach.id, values.deporteId, values.categoriaId, values.instalacionId, values.titulo, values.descripcion, values.fechaHora, values.duracion]);
    return res.status(201).json({ message: 'Entrenamiento creado.', id: result.insertId });
  } catch (error) {
    console.error('[entrenador sesiones POST]', error);
    return res.status(500).json({ message: 'No se pudo crear el entrenamiento.' });
  } finally {
    if (connection) connection.release();
  }
});

router.put('/sesiones/:id', async (req, res) => {
  const coach = await getCoachOrRespond(req, res);
  if (!coach) return;
  const validation = validateSession(req.body, coach.deporte_id);
  if (validation.error) return res.status(400).json({ message: validation.error });
  const values = validation.values;
  let connection;
  try {
    connection = await pool.getConnection();
    const [owned] = await connection.execute(
      'SELECT id FROM sesiones WHERE id = ? AND entrenador_id = ?',
      [req.params.id, coach.id]
    );
    if (!owned.length) return res.status(404).json({ message: 'Entrenamiento no encontrado.' });
    const relationError = await validateSessionRelations(connection, values);
    if (relationError) return res.status(400).json({ message: relationError });
    await connection.execute(`
      UPDATE sesiones SET categoria_id = ?, instalacion_id = ?, titulo = ?, descripcion = ?, fecha_hora = ?, duracion_min = ?
      WHERE id = ? AND entrenador_id = ?
    `, [values.categoriaId, values.instalacionId, values.titulo, values.descripcion, values.fechaHora, values.duracion, req.params.id, coach.id]);
    return res.json({ message: 'Entrenamiento actualizado.' });
  } catch (error) {
    console.error('[entrenador sesiones PUT]', error);
    return res.status(500).json({ message: 'No se pudo actualizar el entrenamiento.' });
  } finally {
    if (connection) connection.release();
  }
});

router.patch('/sesiones/:id/estado', async (req, res) => {
  const coach = await getCoachOrRespond(req, res);
  if (!coach) return;
  const allowedStates = ['en_curso', 'finalizada', 'cancelada'];
  if (!allowedStates.includes(req.body.estado)) {
    return res.status(400).json({ message: 'El estado indicado no es válido.' });
  }
  try {
    const [sessions] = await pool.execute(
      'SELECT estado FROM sesiones WHERE id = ? AND entrenador_id = ?',
      [req.params.id, coach.id]
    );
    if (!sessions.length) return res.status(404).json({ message: 'Entrenamiento no encontrado.' });
    if (sessions[0].estado === 'finalizada' && req.body.estado !== 'finalizada') {
      return res.status(409).json({ message: 'No se puede reabrir un entrenamiento finalizado.' });
    }
    const [result] = await pool.execute(
      'UPDATE sesiones SET estado = ? WHERE id = ? AND entrenador_id = ?',
      [req.body.estado, req.params.id, coach.id]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Entrenamiento no encontrado.' });
    return res.json({ message: 'Estado del entrenamiento actualizado.' });
  } catch (error) {
    console.error('[entrenador sesiones estado]', error);
    return res.status(500).json({ message: 'No se pudo actualizar el estado.' });
  }
});

router.get('/sesiones/:id/asistencias', async (req, res) => {
  const coach = await getCoachOrRespond(req, res);
  if (!coach) return;
  try {
    const session = await findOwnedSession(req.params.id, coach.id);
    if (!session) return res.status(404).json({ message: 'Entrenamiento no encontrado.' });
    const [rows] = await pool.execute(`
      SELECT a.id AS atleta_id, u.nombre, u.apellido, c.nombre AS categoria,
             COALESCE(x.presente, FALSE) AS presente, COALESCE(x.observacion, '') AS observacion
      FROM atletas a
      JOIN usuarios u ON u.id = a.usuario_id
      LEFT JOIN categorias c ON c.id = a.categoria_id
      LEFT JOIN asistencias x ON x.atleta_id = a.id AND x.sesion_id = ?
      WHERE a.entrenador_id = ? AND a.deporte_id = ? AND a.estado_medico <> 'no_apto' AND u.activo = TRUE
        AND (? IS NULL OR a.categoria_id = ?)
      ORDER BY u.apellido, u.nombre
    `, [session.id, coach.id, session.deporte_id, session.categoria_id, session.categoria_id]);
    return res.json(rows);
  } catch (error) {
    console.error('[entrenador asistencias GET]', error);
    return res.status(500).json({ message: 'No se pudo cargar la asistencia.' });
  }
});

router.put('/sesiones/:id/asistencias', async (req, res) => {
  const coach = await getCoachOrRespond(req, res);
  if (!coach) return;
  const attendance = req.body.asistencias;
  if (!Array.isArray(attendance)) return res.status(400).json({ message: 'La lista de asistencias no es válida.' });
  const uniqueAthleteIds = [...new Set(attendance.map(item => Number(item.atleta_id)))];
  if (uniqueAthleteIds.some(id => !Number.isInteger(id) || id <= 0) || uniqueAthleteIds.length !== attendance.length) {
    return res.status(400).json({ message: 'Hay atletas duplicados o identificadores inválidos.' });
  }
  if (attendance.some(item => typeof item.presente !== 'boolean'
    || String(item.observacion || '').length > 200
    || (!item.presente && !absenceReasons.has(String(item.observacion || '').trim())))) {
    return res.status(400).json({ message: 'Revisa los estados y observaciones de asistencia.' });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    const [sessionRows] = await connection.execute(
      'SELECT id, deporte_id, categoria_id, estado FROM sesiones WHERE id = ? AND entrenador_id = ?',
      [req.params.id, coach.id]
    );
    if (!sessionRows.length) return res.status(404).json({ message: 'Entrenamiento no encontrado.' });
    const session = sessionRows[0];
    if (session.estado === 'finalizada') {
      return res.status(409).json({ message: 'No se puede editar la asistencia de un entrenamiento finalizado.' });
    }
    if (uniqueAthleteIds.length) {
      const placeholders = uniqueAthleteIds.map(() => '?').join(',');
      const [athletes] = await connection.execute(`
        SELECT a.id FROM atletas a
        JOIN usuarios u ON u.id = a.usuario_id AND u.activo = TRUE
        WHERE a.id IN (${placeholders}) AND a.entrenador_id = ? AND a.deporte_id = ?
          AND a.estado_medico <> 'no_apto' AND (? IS NULL OR a.categoria_id = ?)
      `, [...uniqueAthleteIds, coach.id, session.deporte_id, session.categoria_id, session.categoria_id]);
      if (athletes.length !== uniqueAthleteIds.length) {
        return res.status(403).json({ message: 'La asistencia incluye atletas fuera de este plantel.' });
      }
    }

    await connection.beginTransaction();
    transactionStarted = true;
    for (const item of attendance) {
      await connection.execute(`
        INSERT INTO asistencias (sesion_id, atleta_id, presente, observacion)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE presente = VALUES(presente), observacion = VALUES(observacion), registrado_en = CURRENT_TIMESTAMP
      `, [session.id, Number(item.atleta_id), item.presente, item.presente ? null : String(item.observacion).trim()]);
    }
    await connection.commit();
    transactionStarted = false;
    return res.json({ message: 'Asistencia guardada.' });
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback();
    console.error('[entrenador asistencias PUT]', error);
    return res.status(500).json({ message: 'No se pudo guardar la asistencia.' });
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;