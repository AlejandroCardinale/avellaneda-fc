/**
 * ============================================================
 * MIGRATE-PERFILES-FALTANTES.JS
 * ============================================================
 * Corrige cuentas aprobadas que quedaron solo en la tabla `usuarios`
 * sin su registro en la tabla del rol (`atletas` / `entrenadores`).
 * Esto pudo pasar con versiones anteriores del flujo de aprobación
 * o al cambiar el rol desde el panel (opción ya eliminada).
 *
 * Es idempotente: solo inserta lo que falta.
 * Uso:  node migrate-perfiles-faltantes.js
 * ============================================================
 */
const pool = require('./db');

async function main() {
  const [faltantes] = await pool.query(`
    SELECT u.id, u.email, u.dni, r.nombre AS rol
    FROM usuarios u
    JOIN roles r ON r.id = u.rol_id
    LEFT JOIN atletas a ON a.usuario_id = u.id
    LEFT JOIN entrenadores e ON e.usuario_id = u.id
    WHERE u.estado_registro = 'aprobado'
      AND ((r.nombre = 'atleta' AND a.id IS NULL)
        OR (r.nombre = 'entrenador' AND e.id IS NULL))
  `);

  for (const u of faltantes) {
    if (u.rol === 'atleta') {
      await pool.execute(
        `INSERT INTO atletas (usuario_id, deporte_id, categoria_id, dni, estado_medico)
         VALUES (?, 1, NULL, ?, 'apto')`,
        [u.id, u.dni || null]
      );
    } else {
      await pool.execute(
        `INSERT INTO entrenadores (usuario_id, deporte_id, especialidad, dni)
         VALUES (?, 1, 'General', ?)`,
        [u.id, u.dni || null]
      );
    }
    console.log(`✔ Perfil de ${u.rol} creado para el usuario ${u.id}`);
  }
  console.log(`Listo. Perfiles corregidos: ${faltantes.length}`);
}

main()
  .catch(err => { console.error('Error:', err.message); process.exitCode = 1; })
  .finally(() => pool.end());
