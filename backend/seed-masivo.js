/**
 * seed-masivo.js
 * Carga masiva: 600 atletas + sesiones + asistencias
 * Todos los atletas tienen contraseña: Atleta1234!
 */
require('dotenv').config();
const pool = require('./db');

// ── Hash bcrypt pre-calculado para "Atleta1234!" (salt 12) ──────────
const PASS_HASH = '$2b$12$a6kziXiNfPDl.HmPsrfipOk5K7qnktLSx3rt6s7.pXpraveJ6cKe2';

// ── Datos de generación ──────────────────────────────────────────────
const NOMBRES = [
  'Santiago','Matías','Facundo','Nicolás','Ezequiel','Agustín','Leandro',
  'Rodrigo','Luciano','Sebastián','Ignacio','Gonzalo','Federico','Martín',
  'Tomás','Emiliano','Damián','Leonardo','Cristian','Diego','Alejandro',
  'Maximiliano','Pablo','Javier','Ramiro','Gustavo','Hernán','Claudio',
  'Ricardo','Sergio','Andrés','Marcos','Franco','Esteban','Gabriel',
  'Valentín','Julián','Nahuel','Axel','Brian','Kevin','Luca','Thiago',
  'Miriam','Florencia','Valentina','Camila','Lucía','Agustina','Sofía',
  'María','Daniela','Natalia','Vanesa','Paola','Carolina','Valeria',
  'Romina','Sabrina','Gisela','Noelia','Silvana','Rocío','Micaela',
  'Melina','Celeste','Brenda','Aldana','Ayelén','Karina','Lorena'
];
const APELLIDOS = [
  'García','Rodríguez','González','Fernández','López','Martínez','Sánchez',
  'Pérez','Gómez','Díaz','Torres','Ramírez','Flores','Acosta','Medina',
  'Rojas','Herrera','Morales','Jiménez','Ruiz','Alvarez','Romero','Castro',
  'Vargas','Ramos','Suárez','Ortega','Molina','Silva','Mendoza','Guerrero',
  'Núñez','Vega','Reyes','Cruz','Ríos','Cabrera','Peralta','Sosa','Luna',
  'Benítez','Miranda','Aguirre','Ríos','Ibáñez','Navarro','Ponce','Serrano',
  'Carrillo','Delgado','Fuentes','Blanco','Salinas','Espinoza','Paredes',
  'Figueroa','Vera','Villanueva','Chávez','Bravo','Mejía','Cortés','Lara'
];

// Deportes y sus categorías (id según el seed base)
const DEPORTES = [
  { id:1, nombre:'Futbol',         categorias:[1,2,3,4],       posiciones:['Delantero','Mediocampista','Defensor','Arquero','Lateral'] },
  { id:2, nombre:'Natacion',       categorias:[5,6,7],         posiciones:[null] },
  { id:3, nombre:'Tenis',          categorias:[8,9],           posiciones:[null] },
  { id:4, nombre:'Gimnasio',       categorias:[],              posiciones:[null] },
  { id:5, nombre:'Basquet',        categorias:[10,11,12,13],   posiciones:['Base','Escolta','Alero','Ala-Pivot','Pivot'] },
  { id:6, nombre:'Voley',          categorias:[14,15],         posiciones:['Armador','Libero','Central','Opuesto','Punta'] },
  { id:7, nombre:'Atletismo',      categorias:[],              posiciones:[null] },
  { id:8, nombre:'Artes Marciales',categorias:[],              posiciones:[null] }
];

const ESTADOS_MEDICOS = ['apto','apto','apto','apto','pendiente','no_apto']; // más aptos

// ── Helpers ──────────────────────────────────────────────────────────
function rand(arr)   { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randDate(startYear, endYear) {
  const start = new Date(startYear, 0, 1).getTime();
  const end   = new Date(endYear,   11,31).getTime();
  return new Date(start + Math.random() * (end - start)).toISOString().split('T')[0];
}
function chunk(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

// ── Main ─────────────────────────────────────────────────────────────
async function main() {
  const conn = await pool.getConnection();
  console.log('\n🌱 SEED MASIVO — Avellaneda FC\n' + '═'.repeat(50));

  try {
    // ── 1. USUARIOS (600) ──────────────────────────────────────────
    console.log('\n📋 Paso 1/4: Creando 600 usuarios atletas...');

    // Obtener el último DNI y número de socio para no repetir
    const [[{ maxDni }]] = await conn.query(
      `SELECT COALESCE(MAX(CAST(REPLACE(dni,'-','') AS UNSIGNED)), 40000000) AS maxDni FROM usuarios WHERE dni IS NOT NULL AND dni REGEXP '^[0-9]+$'`
    );
    const [[{ maxSocio }]] = await conn.query(
      `SELECT COALESCE(MAX(CAST(REPLACE(numero_socio,'S-','') AS UNSIGNED)), 100) AS maxSocio FROM atletas WHERE numero_socio IS NOT NULL`
    );

    let dniBase   = Number(maxDni)   + 1;
    let socioBase = Number(maxSocio) + 1;

    const usuariosInsert = [];
    for (let i = 0; i < 600; i++) {
      const nombre   = rand(NOMBRES);
      const apellido = rand(APELLIDOS);
      const dni      = String(dniBase + i);
      const email    = `atleta.${dni}@avellanedafc.com`;
      usuariosInsert.push([3, nombre, apellido, email, PASS_HASH, null, dni, true, 'aprobado']);
    }

    // Insert en batches de 50
    let usuariosCreados = 0;
    for (const batch of chunk(usuariosInsert, 50)) {
      await conn.query(
        `INSERT IGNORE INTO usuarios (rol_id,nombre,apellido,email,password_hash,telefono,dni,activo,estado_registro) VALUES ?`,
        [batch]
      );
      usuariosCreados += batch.length;
      process.stdout.write(`\r  → ${usuariosCreados}/600 usuarios`);
    }
    console.log('\n  ✅ Usuarios creados');

    // Obtener IDs de los nuevos usuarios
    const [nuevosUsuarios] = await conn.query(
      `SELECT id, dni FROM usuarios WHERE dni BETWEEN ? AND ? ORDER BY id`,
      [String(dniBase), String(dniBase + 599)]
    );

    // ── 2. ATLETAS (600) ───────────────────────────────────────────
    console.log('\n📋 Paso 2/4: Creando 600 perfiles de atleta...');

    const atletasInsert = [];
    for (let i = 0; i < nuevosUsuarios.length; i++) {
      const u       = nuevosUsuarios[i];
      const deporte = DEPORTES[i % DEPORTES.length]; // distribución equitativa
      const catArr  = deporte.categorias.length ? deporte.categorias : [null];
      const catId   = rand(catArr);
      const pos     = rand(deporte.posiciones);
      const estado  = rand(ESTADOS_MEDICOS);
      const nacimiento = randDate(1990, 2010);
      const socio   = `S-${String(socioBase + i).padStart(4, '0')}`;

      atletasInsert.push([
        u.id, deporte.id, catId, nacimiento, u.dni, socio, pos, estado
      ]);
    }

    let atletasCreados = 0;
    for (const batch of chunk(atletasInsert, 50)) {
      await conn.query(
        `INSERT IGNORE INTO atletas (usuario_id,deporte_id,categoria_id,fecha_nacimiento,dni,numero_socio,posicion,estado_medico) VALUES ?`,
        [batch]
      );
      atletasCreados += batch.length;
      process.stdout.write(`\r  → ${atletasCreados}/600 atletas`);
    }
    console.log('\n  ✅ Atletas creados');

    // Obtener IDs de atletas recién creados
    const [atletasNuevos] = await conn.query(
      `SELECT a.id AS atleta_id, a.deporte_id
       FROM atletas a
       JOIN usuarios u ON u.id = a.usuario_id
       WHERE u.dni BETWEEN ? AND ?
       ORDER BY a.id`,
      [String(dniBase), String(dniBase + 599)]
    );

    // ── 3. SESIONES DE ENTRENAMIENTO ───────────────────────────────
    console.log('\n📋 Paso 3/4: Creando sesiones de entrenamiento...');

    // Obtener entrenadores existentes por deporte
    const [entrenadores] = await conn.query(
      `SELECT id, deporte_id FROM entrenadores`
    );

    // Necesitamos al menos un entrenador por deporte
    // Si no existe, usamos el primero para ese deporte
    const entByDeporte = {};
    for (const e of entrenadores) {
      if (!entByDeporte[e.deporte_id]) entByDeporte[e.deporte_id] = e.id;
    }
    const defaultEntrenador = entrenadores[0]?.id || 1;

    const sesionesInsert = [];
    // Crear 4 sesiones por deporte en los últimos 90 días
    for (const dep of DEPORTES) {
      const entId = entByDeporte[dep.id] || defaultEntrenador;
      for (let s = 0; s < 4; s++) {
        const diasAtras = randInt(1, 90);
        const fecha = new Date();
        fecha.setDate(fecha.getDate() - diasAtras);
        const fechaStr = fecha.toISOString().slice(0, 19).replace('T', ' ');
        sesionesInsert.push([
          entId, dep.id, `Entrenamiento ${dep.nombre} #${s+1}`, fechaStr, randInt(60, 120), 'finalizada'
        ]);
      }
    }

    const [sesRes] = await conn.query(
      `INSERT INTO sesiones (entrenador_id,deporte_id,titulo,fecha_hora,duracion_min,estado) VALUES ?`,
      [sesionesInsert]
    );
    const primerSesionId = sesRes.insertId;
    const totalSesiones  = sesionesInsert.length;
    console.log(`  ✅ ${totalSesiones} sesiones creadas (id ${primerSesionId} al ${primerSesionId + totalSesiones - 1})`);

    // Obtener sesiones recién creadas con su deporte
    const [sesiones] = await conn.query(
      `SELECT id, deporte_id FROM sesiones WHERE id >= ? ORDER BY id`,
      [primerSesionId]
    );

    // Mapear sesiones por deporte
    const sesByDeporte = {};
    for (const s of sesiones) {
      if (!sesByDeporte[s.deporte_id]) sesByDeporte[s.deporte_id] = [];
      sesByDeporte[s.deporte_id].push(s.id);
    }

    // ── 4. ASISTENCIAS ─────────────────────────────────────────────
    console.log('\n📋 Paso 4/4: Registrando asistencias (el trigger se activa aquí)...');
    console.log('  ⚡ Cada INSERT dispara trg_actualizar_estadisticas_asistencia');

    let asistenciasTotal = 0;
    const asistInsert = [];

    for (const atleta of atletasNuevos) {
      const depId    = atleta.deporte_id;
      const sesIds   = sesByDeporte[depId] || sesiones.slice(0, 2).map(s => s.id);

      for (const sesId of sesIds) {
        // 75% probabilidad de presencia (realista)
        const presente = Math.random() < 0.75 ? 1 : 0;
        asistInsert.push([sesId, atleta.atleta_id, presente]);
      }
    }

    // Insert en batches de 100 (el trigger se ejecuta por cada fila)
    let asistCreadas = 0;
    for (const batch of chunk(asistInsert, 100)) {
      await conn.query(
        `INSERT IGNORE INTO asistencias (sesion_id, atleta_id, presente) VALUES ?`,
        [batch]
      );
      asistCreadas += batch.length;
      process.stdout.write(`\r  → ${asistCreadas}/${asistInsert.length} asistencias`);
    }
    asistenciasTotal = asistCreadas;
    console.log(`\n  ✅ ${asistenciasTotal} asistencias registradas`);

    // ── RESUMEN ────────────────────────────────────────────────────
    console.log('\n' + '═'.repeat(50));
    console.log('✅ SEED COMPLETADO\n');

    const [[{ totalAtletas }]] = await conn.query(`SELECT COUNT(*) AS totalAtletas FROM atletas`);
    const [[{ totalSes     }]] = await conn.query(`SELECT COUNT(*) AS totalSes FROM sesiones`);
    const [[{ totalAsist   }]] = await conn.query(`SELECT COUNT(*) AS totalAsist FROM asistencias`);
    const [[{ totalEstad   }]] = await conn.query(`SELECT COUNT(*) AS totalEstad FROM estadisticas_asistencia`);

    console.log(`  👥 Total atletas en BD:        ${totalAtletas}`);
    console.log(`  🏋️  Total sesiones en BD:       ${totalSes}`);
    console.log(`  📋 Total asistencias en BD:    ${totalAsist}`);
    console.log(`  📊 Filas en estadisticas_asist: ${totalEstad}  ← actualizadas por el TRIGGER`);
    console.log('');
    console.log('  Contraseña de todos los nuevos atletas: Atleta1234!');
    console.log('  Email formato: atleta.<dni>@avellanedafc.com\n');

  } catch (err) {
    console.error('\n❌ Error:', err.message);
    if (err.sqlState) console.error('   SQL State:', err.sqlState);
    console.error(err);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

main();
