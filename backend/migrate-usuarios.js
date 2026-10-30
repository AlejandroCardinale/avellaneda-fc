require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('./db');

const TOTAL_ATLETAS = 100;
const TOTAL_ENTRENADORES = 20;
const PASSWORD_SEMILLA = 'Avellaneda2026!';
const NOMBRES = [
  'Mateo', 'Valentina', 'Benjamin', 'Camila', 'Joaquin',
  'Martina', 'Santiago', 'Sofia', 'Tomas', 'Lucia',
  'Felipe', 'Emma', 'Thiago', 'Catalina', 'Nicolas',
  'Julieta', 'Bautista', 'Mia', 'Lautaro', 'Renata'
];
const APELLIDOS = [
  'Gonzalez', 'Rodriguez', 'Gomez', 'Fernandez', 'Lopez',
  'Diaz', 'Martinez', 'Perez', 'Romero', 'Sosa',
  'Torres', 'Silva', 'Ramirez', 'Acosta', 'Benitez',
  'Medina', 'Herrera', 'Suarez', 'Aguirre', 'Molina'
];
const POSICIONES = {
  'Fútbol': ['Delantero', 'Defensor', 'Mediocampista', 'Arquero'],
  'Básquet': ['Base', 'Escolta', 'Alero', 'Pívot'],
  'Vóley': ['Armador', 'Punta', 'Central', 'Líbero'],
  'Atletismo': ['Velocidad', 'Fondo', 'Salto', 'Lanzamiento']
};

function distribuir(total, deportes) {
  const base = Math.floor(total / deportes.length);
  const resto = total % deportes.length;
  return deportes.map((deporte, indice) => ({
    deporte,
    cantidad: base + (indice < resto ? 1 : 0)
  }));
}

function fechaNacimiento(indice) {
  const anio = 1990 + (indice % 20);
  const mes = (indice % 12) + 1;
  const dia = (indice % 27) + 1;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

async function obtenerColumnas(connection, tabla) {
  const [rows] = await connection.execute(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
  `, [tabla]);
  return new Set(rows.map(row => row.COLUMN_NAME));
}

async function obtenerOInsertarUsuario(connection, registro, rolId, columnasUsuarios) {
  const [usuarios] = await connection.execute(
    'SELECT id, rol_id FROM usuarios WHERE email = ? LIMIT 1',
    [registro.email]
  );
  if (usuarios.length) {
    if (Number(usuarios[0].rol_id) !== Number(rolId)) {
      throw new Error(`El correo semilla ${registro.email} ya existe con otro rol.`);
    }
    return Number(usuarios[0].id);
  }

  const campos = ['rol_id', 'nombre', 'apellido', 'email', 'password_hash', 'telefono'];
  const valores = [
    rolId,
    registro.nombre,
    registro.apellido,
    registro.email,
    registro.passwordHash,
    registro.telefono
  ];

  if (columnasUsuarios.has('dni')) {
    campos.push('dni');
    valores.push(registro.dni);
  }
  if (columnasUsuarios.has('activo')) {
    campos.push('activo');
    valores.push(true);
  }
  if (columnasUsuarios.has('estado_registro')) {
    campos.push('estado_registro');
    valores.push('aprobado');
  }

  const placeholders = campos.map(() => '?').join(', ');
  const [result] = await connection.execute(
    `INSERT INTO usuarios (${campos.join(', ')}) VALUES (${placeholders})`,
    valores
  );
  return Number(result.insertId);
}

async function obtenerPerfilExistente(connection, tabla, usuarioId, deporteId) {
  const [rows] = await connection.execute(
    `SELECT id, deporte_id FROM ${tabla} WHERE usuario_id = ? LIMIT 1`,
    [usuarioId]
  );
  if (!rows.length) return null;
  if (Number(rows[0].deporte_id) !== Number(deporteId)) {
    throw new Error(`El perfil semilla de usuario ${usuarioId} ya pertenece a otro deporte.`);
  }
  return Number(rows[0].id);
}

async function crearEntrenador(connection, registro, rolId, columnasUsuarios) {
  const usuarioId = await obtenerOInsertarUsuario(connection, registro, rolId, columnasUsuarios);
  const perfilId = await obtenerPerfilExistente(connection, 'entrenadores', usuarioId, registro.deporte.id);
  if (perfilId) return perfilId;

  const [result] = await connection.execute(`
    INSERT INTO entrenadores (usuario_id, deporte_id, especialidad, licencia, fecha_ingreso)
    VALUES (?, ?, ?, ?, CURDATE())
  `, [
    usuarioId,
    registro.deporte.id,
    `Entrenamiento general de ${registro.deporte.nombre}`,
    `SEM-TEC-${String(registro.indice).padStart(3, '0')}`
  ]);
  return Number(result.insertId);
}

async function crearAtleta(connection, registro, rolId, columnasUsuarios, tieneEntrenadorId) {
  const usuarioId = await obtenerOInsertarUsuario(connection, registro, rolId, columnasUsuarios);
  const perfilId = await obtenerPerfilExistente(connection, 'atletas', usuarioId, registro.deporte.id);
  if (perfilId) return perfilId;

  const categoria = registro.categorias.length
    ? registro.categorias[registro.indice % registro.categorias.length]
    : null;
  const posiciones = POSICIONES[registro.deporte.nombre];
  const posicion = posiciones ? posiciones[registro.indice % posiciones.length] : null;
  const columnas = [
    'usuario_id', 'deporte_id', 'categoria_id', 'fecha_nacimiento',
    'dni', 'numero_socio', 'fecha_alta', 'posicion', 'estado_medico'
  ];
  const valores = [
    usuarioId,
    registro.deporte.id,
    categoria?.id || null,
    registro.fechaNacimiento,
    registro.dni,
    `SEM-A-${String(registro.indice).padStart(3, '0')}`,
    posicion,
    'apto'
  ];
  const expresiones = ['?', '?', '?', '?', '?', '?', 'CURDATE()', '?', '?'];

  if (tieneEntrenadorId) {
    columnas.push('entrenador_id');
    valores.push(registro.entrenadorId);
    expresiones.push('?');
  }

  const [result] = await connection.execute(
    `INSERT INTO atletas (${columnas.join(', ')}) VALUES (${expresiones.join(', ')})`,
    valores
  );
  return Number(result.insertId);
}

async function verificarPerfiles(connection, tabla, emailPrefix, esperado, rol, deportes, minimoPorDeporte) {
  const [totalRows] = await connection.execute(`
    SELECT COUNT(*) AS total
    FROM ${tabla} perfil
    JOIN usuarios usuario ON usuario.id = perfil.usuario_id
    JOIN roles r ON r.id = usuario.rol_id
    WHERE r.nombre = ? AND usuario.email LIKE ?
  `, [rol, `${emailPrefix}%`]);
  if (Number(totalRows[0].total) !== esperado) {
    throw new Error(`Se esperaban ${esperado} perfiles ${rol} semilla y se encontraron ${totalRows[0].total}.`);
  }

  const [porDeporte] = await connection.execute(`
    SELECT d.id AS deporte_id, d.nombre, COUNT(perfil.id) AS total
    FROM deportes d
    LEFT JOIN (
      SELECT perfil.id, perfil.deporte_id
      FROM ${tabla} perfil
      JOIN usuarios usuario ON usuario.id = perfil.usuario_id
      JOIN roles r ON r.id = usuario.rol_id
      WHERE r.nombre = ? AND usuario.email LIKE ?
    ) perfil ON perfil.deporte_id = d.id
    WHERE d.activo = TRUE
    GROUP BY d.id, d.nombre
  `, [rol, `${emailPrefix}%`]);
  if (porDeporte.length !== deportes.length || porDeporte.some(row => Number(row.total) < minimoPorDeporte)) {
    throw new Error(`La distribución de perfiles ${rol} no cumple el mínimo de ${minimoPorDeporte} por deporte.`);
  }
}

async function migrar() {
  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    const columnasUsuarios = await obtenerColumnas(connection, 'usuarios');
    const columnasAtletas = await obtenerColumnas(connection, 'atletas');
    const [roles] = await connection.execute(
      "SELECT id, nombre FROM roles WHERE nombre IN ('atleta', 'entrenador')"
    );
    const rolesPorNombre = new Map(roles.map(rol => [rol.nombre, Number(rol.id)]));
    if (!rolesPorNombre.has('atleta') || !rolesPorNombre.has('entrenador')) {
      throw new Error('Faltan los roles atleta o entrenador en la tabla roles.');
    }

    const [deportes] = await connection.execute(
      'SELECT id, nombre FROM deportes WHERE activo = TRUE ORDER BY id'
    );
    if (!deportes.length) throw new Error('No hay deportes activos para asignar los perfiles.');
    if (deportes.length > 10) {
      throw new Error('No se pueden cumplir los mínimos solicitados: hay más de 10 deportes activos.');
    }

    const [categorias] = await connection.execute(
      'SELECT id, deporte_id FROM categorias ORDER BY id'
    );
    const categoriasPorDeporte = new Map();
    for (const categoria of categorias) {
      const lista = categoriasPorDeporte.get(Number(categoria.deporte_id)) || [];
      lista.push({ id: Number(categoria.id) });
      categoriasPorDeporte.set(Number(categoria.deporte_id), lista);
    }
    const [entrenadorIdColumn] = await connection.execute(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'atletas'
        AND COLUMN_NAME = 'entrenador_id'
    `);
    const tieneEntrenadorId = entrenadorIdColumn.length > 0;
    const passwordHash = await bcrypt.hash(PASSWORD_SEMILLA, 12);
    const conteoEntrenadores = distribuir(TOTAL_ENTRENADORES, deportes);
    const conteoAtletas = distribuir(TOTAL_ATLETAS, deportes);
    const entrenadoresPorDeporte = new Map();
    let indiceEntrenador = 0;
    let indiceAtleta = 0;

    await connection.beginTransaction();
    transactionStarted = true;
    for (const { deporte, cantidad } of conteoEntrenadores) {
      const ids = [];
      for (let i = 0; i < cantidad; i += 1) {
        indiceEntrenador += 1;
        const registro = {
          indice: indiceEntrenador,
          deporte,
          nombre: NOMBRES[(indiceEntrenador + 5) % NOMBRES.length],
          apellido: APELLIDOS[(indiceEntrenador + 7) % APELLIDOS.length],
          email: `semilla.entrenador.${String(indiceEntrenador).padStart(3, '0')}@avellanedafc.com`,
          telefono: `114${String(indiceEntrenador).padStart(7, '0')}`,
          dni: String(97000000 + indiceEntrenador),
          passwordHash
        };
        ids.push(await crearEntrenador(connection, registro, rolesPorNombre.get('entrenador'), columnasUsuarios));
      }
      entrenadoresPorDeporte.set(Number(deporte.id), ids);
    }

    for (const { deporte, cantidad } of conteoAtletas) {
      const entrenadores = entrenadoresPorDeporte.get(Number(deporte.id));
      if (!entrenadores || entrenadores.length < 2) {
        throw new Error(`El deporte ${deporte.nombre} no tiene al menos dos entrenadores semilla.`);
      }
      for (let i = 0; i < cantidad; i += 1) {
        indiceAtleta += 1;
        const registro = {
          indice: indiceAtleta,
          deporte,
          categorias: categoriasPorDeporte.get(Number(deporte.id)) || [],
          nombre: NOMBRES[(indiceAtleta - 1) % NOMBRES.length],
          apellido: APELLIDOS[(indiceAtleta - 1) % APELLIDOS.length],
          email: `semilla.atleta.${String(indiceAtleta).padStart(3, '0')}@avellanedafc.com`,
          telefono: `115${String(indiceAtleta).padStart(7, '0')}`,
          dni: String(96000000 + indiceAtleta),
          fechaNacimiento: fechaNacimiento(indiceAtleta),
          entrenadorId: entrenadores[(i + 1) % entrenadores.length],
          passwordHash
        };
        await crearAtleta(
          connection,
          registro,
          rolesPorNombre.get('atleta'),
          columnasUsuarios,
          tieneEntrenadorId && columnasAtletas.has('entrenador_id')
        );
      }
    }

    await verificarPerfiles(
      connection, 'atletas', 'semilla.atleta.', TOTAL_ATLETAS, 'atleta', deportes, 10
    );
    await verificarPerfiles(
      connection, 'entrenadores', 'semilla.entrenador.', TOTAL_ENTRENADORES, 'entrenador', deportes, 2
    );
    await connection.commit();
    transactionStarted = false;

    console.log(`Migración completada: ${TOTAL_ATLETAS} atletas y ${TOTAL_ENTRENADORES} entrenadores.`);
    for (let i = 0; i < deportes.length; i += 1) {
      console.log(
        `- ${deportes[i].nombre}: ${conteoAtletas[i].cantidad} atletas, ${conteoEntrenadores[i].cantidad} entrenadores`
      );
    }
    console.log(`Contraseña inicial para las cuentas semilla: ${PASSWORD_SEMILLA}`);
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback();
    console.error('No se pudo completar la migración de usuarios:', error.message);
    throw error;
  } finally {
    if (connection) connection.release();
    await pool.end();
  }
}

migrar().catch(() => {
  process.exitCode = 1;
});
