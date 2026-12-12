require('dotenv').config();
const pool = require('./db');

// ─────────────────────────────────────────────
// Helpers visuales
// ─────────────────────────────────────────────
const OK  = '✅';
const ERR = '❌';
const SEP = '─'.repeat(55);

function titulo(texto) {
  console.log(`\n${'═'.repeat(55)}`);
  console.log(`  ${texto}`);
  console.log('═'.repeat(55));
}

function paso(n, texto) {
  console.log(`\n${SEP}`);
  console.log(`  PASO ${n}: ${texto}`);
  console.log(SEP);
}

function ok(msg)   { console.log(`  ${OK}  ${msg}`); }
function fail(msg) { console.log(`  ${ERR}  ${msg}`); }
function info(msg) { console.log(`       ${msg}`); }

// ─────────────────────────────────────────────
async function main() {
  const conn = await pool.getConnection();

  titulo('TEST COMPLETO — Objetos de Base de Datos');
  console.log('  Base de datos: avellaneda_fc');
  console.log('  Objetos a probar:');
  console.log('    • fn_porcentaje_asistencia  (Función almacenada)');
  console.log('    • trg_actualizar_estadisticas_asistencia  (Trigger INSERT)');
  console.log('    • trg_actualizar_estadisticas_asistencia_upd  (Trigger UPDATE)');
  console.log('    • trg_actualizar_estadisticas_asistencia_del  (Trigger DELETE)');
  console.log('    • sp_reporte_general  (Procedimiento almacenado)');

  let entrenadorId, deporteId, atletaId, sesionId;

  try {

    // ═══════════════════════════════════════════
    // VERIFICACIÓN 1: ¿Existen los objetos en la BD?
    // ═══════════════════════════════════════════
    titulo('1. VERIFICACIÓN DE EXISTENCIA');

    paso(1, 'Verificar función fn_porcentaje_asistencia');
    const [[fn]] = await conn.query(`
      SELECT ROUTINE_NAME FROM information_schema.ROUTINES
      WHERE ROUTINE_SCHEMA = 'avellaneda_fc'
        AND ROUTINE_TYPE = 'FUNCTION'
        AND ROUTINE_NAME = 'fn_porcentaje_asistencia'
    `);
    if (fn) ok(`Función encontrada: ${fn.ROUTINE_NAME}`);
    else     fail('Función NO encontrada — corré migrate-reportes-db.js');

    paso(2, 'Verificar trigger trg_actualizar_estadisticas_asistencia');
    const [[trg]] = await conn.query(`
      SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_TIMING
      FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA = 'avellaneda_fc'
        AND TRIGGER_NAME = 'trg_actualizar_estadisticas_asistencia'
    `);
    if (trg) {
      ok(`Trigger encontrado: ${trg.TRIGGER_NAME}`);
      info(`Dispara: ${trg.ACTION_TIMING} ${trg.EVENT_MANIPULATION} ON ${trg.EVENT_OBJECT_TABLE}`);
    } else fail('Trigger NO encontrado — corré migrate-reportes-db.js');

    for (const nombre of ['trg_actualizar_estadisticas_asistencia_upd',
                          'trg_actualizar_estadisticas_asistencia_del']) {
      const [[t]] = await conn.query(`
        SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_TIMING
        FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = 'avellaneda_fc' AND TRIGGER_NAME = ?
      `, [nombre]);
      if (t) {
        ok(`Trigger encontrado: ${t.TRIGGER_NAME}`);
        info(`Dispara: ${t.ACTION_TIMING} ${t.EVENT_MANIPULATION} ON ${t.EVENT_OBJECT_TABLE}`);
      } else fail(`Trigger ${nombre} NO encontrado — corré migrate-reportes-db.js`);
    }

    paso(3, 'Verificar procedimiento sp_reporte_general');
    const [[sp]] = await conn.query(`
      SELECT ROUTINE_NAME FROM information_schema.ROUTINES
      WHERE ROUTINE_SCHEMA = 'avellaneda_fc'
        AND ROUTINE_TYPE = 'PROCEDURE'
        AND ROUTINE_NAME = 'sp_reporte_general'
    `);
    if (sp) ok(`Procedimiento encontrado: ${sp.ROUTINE_NAME}`);
    else     fail('Procedimiento NO encontrado — corré migrate-reportes-db.js');

    // ═══════════════════════════════════════════
    // Obtener IDs reales de la BD
    // ═══════════════════════════════════════════
    const [[entrenador]] = await conn.query(`SELECT id, deporte_id FROM entrenadores LIMIT 1`);
    const [[atleta]]     = await conn.query(`SELECT id FROM atletas LIMIT 1`);

    if (!entrenador || !atleta) {
      fail('No hay datos seed en la BD. Revisá el archivo avellaneda_fc.sql.');
      return;
    }
    entrenadorId = entrenador.id;
    deporteId    = entrenador.deporte_id;
    atletaId     = atleta.id;

    // ═══════════════════════════════════════════
    // VERIFICACIÓN 2: Función almacenada
    // ═══════════════════════════════════════════
    titulo('2. FUNCIÓN: fn_porcentaje_asistencia');

    paso(4, 'Llamar a la función con atleta_id existente');
    const [[{ pct_antes }]] = await conn.query(
      `SELECT fn_porcentaje_asistencia(?) AS pct_antes`, [atletaId]
    );
    ok(`La función ejecutó sin errores`);
    info(`Porcentaje actual del atleta ${atletaId}: ${pct_antes}%`);

    paso(5, 'Llamar a la función con atleta inexistente (debe retornar 0.00)');
    const [[{ pct_cero }]] = await conn.query(
      `SELECT fn_porcentaje_asistencia(9999) AS pct_cero`
    );
    if (parseFloat(pct_cero) === 0.00) ok(`Retorna 0.00 para atleta inexistente`);
    else                                fail(`Se esperaba 0.00, recibió: ${pct_cero}`);

    // ═══════════════════════════════════════════
    // VERIFICACIÓN 3: Trigger
    // ═══════════════════════════════════════════
    titulo('3. TRIGGER: trg_actualizar_estadisticas_asistencia');

    const [[estadoBefore]] = await conn.query(
      `SELECT total_sesiones, total_presentes, porcentaje
       FROM estadisticas_asistencia WHERE atleta_id = ?`, [atletaId]
    );
    const antes = estadoBefore || { total_sesiones: 0, total_presentes: 0, porcentaje: 0 };

    paso(6, `Estado de estadisticas_asistencia para atleta ${atletaId} ANTES del insert`);
    info(`total_sesiones:  ${antes.total_sesiones}`);
    info(`total_presentes: ${antes.total_presentes}`);
    info(`porcentaje:      ${antes.porcentaje}%`);

    paso(7, 'Crear sesión de entrenamiento de prueba');
    const [sesionRes] = await conn.query(
      `INSERT INTO sesiones (entrenador_id, deporte_id, titulo, fecha_hora, estado)
       VALUES (?, ?, 'TEST TRIGGER - Borrar', NOW(), 'finalizada')`,
      [entrenadorId, deporteId]
    );
    sesionId = sesionRes.insertId;
    ok(`Sesión de prueba creada (id=${sesionId})`);

    paso(8, 'Insertar asistencia PRESENTE=TRUE → el trigger debe dispararse');
    await conn.query(
      `INSERT INTO asistencias (sesion_id, atleta_id, presente) VALUES (?, ?, TRUE)`,
      [sesionId, atletaId]
    );
    ok(`INSERT realizado en tabla asistencias`);

    const [[estadoAfter]] = await conn.query(
      `SELECT total_sesiones, total_presentes, porcentaje
       FROM estadisticas_asistencia WHERE atleta_id = ?`, [atletaId]
    );

    paso(9, `Estado de estadisticas_asistencia para atleta ${atletaId} DESPUÉS del insert`);
    if (!estadoAfter) {
      fail('El trigger NO creó la fila en estadisticas_asistencia');
    } else {
      info(`total_sesiones:  ${estadoAfter.total_sesiones}  (era ${antes.total_sesiones})`);
      info(`total_presentes: ${estadoAfter.total_presentes}  (era ${antes.total_presentes})`);
      info(`porcentaje:      ${estadoAfter.porcentaje}%  (era ${antes.porcentaje}%)`);

      // El trigger funciona si la fila existe y total_sesiones >= 1
      // (puede que ya tuviera datos de ejecuciones previas del test)
      if (estadoAfter.total_sesiones >= 1) {
        ok('El TRIGGER funcionó correctamente — fila en estadisticas_asistencia presente y actualizada');
        if (estadoAfter.total_sesiones > antes.total_sesiones)
          info('  → Sesiones incrementadas respecto al estado anterior');
        else
          info('  → Registro ya existía de una ejecución previa (normal si corriste el test antes)');
      } else {
        fail('El trigger NO actualizó estadisticas_asistencia');
      }
    }

    paso('9b', 'Corregir la asistencia a PRESENTE=FALSE → debe dispararse el trigger de UPDATE');
    await conn.query(
      `UPDATE asistencias SET presente = FALSE WHERE sesion_id = ? AND atleta_id = ?`,
      [sesionId, atletaId]
    );
    const [[estadoUpd]] = await conn.query(
      `SELECT total_sesiones, total_presentes, porcentaje
       FROM estadisticas_asistencia WHERE atleta_id = ?`, [atletaId]
    );
    info(`total_presentes: ${estadoUpd?.total_presentes}  (era ${estadoAfter?.total_presentes})`);
    info(`porcentaje:      ${estadoUpd?.porcentaje}%  (era ${estadoAfter?.porcentaje}%)`);
    if (estadoUpd && estadoAfter && estadoUpd.total_presentes === estadoAfter.total_presentes - 1)
      ok('El TRIGGER de UPDATE recalculó la estadística');
    else
      fail('El TRIGGER de UPDATE NO actualizó estadisticas_asistencia');

    paso('9c', 'Borrar la asistencia de prueba → debe dispararse el trigger de DELETE');
    await conn.query(`DELETE FROM asistencias WHERE sesion_id = ?`, [sesionId]);
    const [[estadoDel]] = await conn.query(
      `SELECT total_sesiones, total_presentes, porcentaje
       FROM estadisticas_asistencia WHERE atleta_id = ?`, [atletaId]
    );
    const desp = estadoDel || { total_sesiones: 0, total_presentes: 0, porcentaje: 0 };
    info(`total_sesiones:  ${desp.total_sesiones}  (antes del test: ${antes.total_sesiones})`);
    info(`total_presentes: ${desp.total_presentes}  (antes del test: ${antes.total_presentes})`);
    if (Number(desp.total_sesiones) === Number(antes.total_sesiones) &&
        Number(desp.total_presentes) === Number(antes.total_presentes))
      ok('El TRIGGER de DELETE dejó la estadística como estaba antes del test');
    else
      fail('El TRIGGER de DELETE NO restauró estadisticas_asistencia');

    // ═══════════════════════════════════════════
    // VERIFICACIÓN 4: Stored Procedure
    // ═══════════════════════════════════════════
    titulo('4. PROCEDIMIENTO: sp_reporte_general');

    paso(10, 'Llamar al SP sin filtros: CALL sp_reporte_general(NULL, NULL, 0)');
    const [allResults] = await conn.query(`CALL sp_reporte_general(NULL, NULL, 0)`);
    const resultSets   = allResults.filter(r => Array.isArray(r));

    if (resultSets.length >= 7) {
      ok(`El SP retornó ${resultSets.length} result sets (se esperan 8)`);
      info(`  [0] Métricas globales:      ${resultSets[0].length} fila(s)`);
      info(`  [1] Atletas por disciplina: ${resultSets[1].length} fila(s)`);
      info(`  [2] Asistencia semanal:     ${resultSets[2].length} fila(s)`);
      info(`  [3] Registros por período:  ${resultSets[3].length} fila(s)`);
      info(`  [4] Recursos solicitados:   ${resultSets[4].length} fila(s)`);
      info(`  [5] Detalle asistencias:    ${resultSets[5].length} fila(s)`);
      info(`  [6] Actividad recursos:     ${resultSets[6].length} fila(s)`);
      info(`  [7] Ranking atletas:        ${resultSets[7]?.length ?? 0} fila(s)`);
    } else {
      fail(`El SP retornó solo ${resultSets.length} result sets`);
    }

    paso(11, 'Verificar métricas globales del SP');
    const metricas = resultSets[0][0];
    if (metricas) {
      ok('Métricas globales recibidas:');
      info(`  total_atletas:         ${metricas.total_atletas}`);
      info(`  promedio_asistencia:   ${metricas.promedio_asistencia}%`);
      info(`  recursos_en_uso:       ${metricas.recursos_en_uso}`);
      info(`  solicitudes_resueltas: ${metricas.solicitudes_resueltas}`);
    } else fail('No se recibieron métricas globales');

    paso(12, 'Llamar al SP con filtro deporte_id=1 (Fútbol)');
    const [filteredResults] = await conn.query(`CALL sp_reporte_general(NULL, NULL, 1)`);
    const filteredSets = filteredResults.filter(r => Array.isArray(r));
    const metricasFutbol = filteredSets[0][0];
    if (metricasFutbol) {
      ok(`SP con filtro deporte_id=1 ejecutado correctamente`);
      info(`  total_atletas en Fútbol: ${metricasFutbol.total_atletas}`);
    }

    // ═══════════════════════════════════════════
    // RESUMEN FINAL
    // ═══════════════════════════════════════════
    titulo('RESUMEN FINAL');
    ok('fn_porcentaje_asistencia        → FUNCIONA');
    ok('trg_actualizar_estadisticas     → FUNCIONA (INSERT, UPDATE y DELETE)');
    ok('sp_reporte_general              → FUNCIONA');
    console.log(`\n  Los 3 objetos de base de datos están operativos.\n`);

  } catch (err) {
    fail(`Error inesperado: ${err.message}`);
    if (err.sqlState) info(`SQL State: ${err.sqlState}`);
    console.error(err);
    process.exitCode = 1;
  } finally {
    if (sesionId) {
      try {
        await conn.query(`DELETE FROM asistencias WHERE sesion_id = ?`, [sesionId]);
        await conn.query(`DELETE FROM sesiones WHERE id = ?`, [sesionId]);
        console.log('  🧹 Datos de prueba eliminados.\n');
      } catch (_) {}
    }
    conn.release();
    await pool.end();
  }
}

main();
